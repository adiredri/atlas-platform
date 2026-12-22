# מה הקובץ: מסגרת קטנה לבדיקות איכות נתונים (DQ, Data Quality).
# למה הוא כאן: בלי תלות בכלים חיצוניים, ולכן רצה אותו דבר בבדיקות, ב-Docker וב-Databricks.
# מה נכנס: DataFrame ורשימת בדיקות.
# מה יוצא: תוצאות שנכתבות ליומן dq_log, ושגיאה שעוצרת את הריצה אם בדיקה חמורה נכשלה.

"""Lightweight data-quality framework.

Deliberately dependency-free (no Great Expectations / DLT) so it runs
identically in local pytest, Docker, and Databricks. Each `Check` is a named
predicate over a DataFrame; `run_checks` evaluates them all, writes a
DQ result log (useful as a Gold table you can dashboard), and raises if any
`error`-severity check fails — which is what should stop a pipeline in CI/CD.
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal

from pyspark.sql import DataFrame, SparkSession

from commissions_pipeline.utils.delta_helpers import write_delta

# error עוצר את ה-pipeline, ו-warn רק מתעד.
Severity = Literal["error", "warn"]

# One id per process = one id per pipeline run (a Databricks task or a CLI invocation),
# so the DQ gate can evaluate exactly the checks of the latest run.
# מזהה אחד לכל ריצה, כדי שהשער (gate) יבדוק רק את הריצה האחרונה.
RUN_ID = uuid.uuid4().hex


# בדיקה אחת. predicate (תנאי) מחזיר את השורות שנכשלו, לא את אלה שעברו.
@dataclass
class Check:
    name: str
    description: str
    predicate: Callable[[DataFrame], DataFrame]  # returns the FAILING rows
    severity: Severity = "error"
    # Fraction of rows allowed to fail before the check counts as failed. 0.0 = zero tolerance.
    # A small tolerance fits checks whose failing rows are quarantined (an expected trickle of
    # bad source rows is normal), while a spike above the threshold still stops the pipeline.
    # אחוז הכשלים המותר. אפס פירושו אפס סובלנות.
    max_failure_ratio: float = 0.0
    # Absolute floor: this many failing rows always pass, whatever the ratio. Daily batches
    # are small (tens of rows), so one bad row can be 5% of a batch; a ratio alone would
    # fail a run over a single quarantined row. Ratio AND floor: a spike still fails.
    # רצפה מוחלטת: באצווה קטנה, שורה רעה אחת לא צריכה להפיל את כל הריצה.
    max_failing_rows: int = 0


# מה שנרשם ביומן על כל בדיקה.
@dataclass
class CheckResult:
    check_name: str
    description: str
    severity: Severity
    failing_rows: int
    total_rows: int
    passed: bool
    max_failure_ratio: float = 0.0


# שגיאה ייעודית לכשל איכות.
class DataQualityError(Exception):
    pass


# ארבע בדיקות מוכנות לשימוש. כאן: ערך חסר.
def not_null(col: str) -> Callable[[DataFrame], DataFrame]:
    return lambda df: df.filter(df[col].isNull())


# ערכים כפולים בעמודה שאמורה להיות ייחודית.
def unique(col: str) -> Callable[[DataFrame], DataFrame]:
    def _f(df: DataFrame) -> DataFrame:
        dupes = df.groupBy(col).count().filter("count > 1").select(col)
        return df.join(dupes, on=col, how="inner")

    return _f


# ערכים שאינם חיוביים.
def positive(col: str) -> Callable[[DataFrame], DataFrame]:
    return lambda df: df.filter((df[col].isNotNull()) & (df[col] <= 0))


# ערכים מחוץ לרשימה המותרת.
def in_set(col: str, allowed: set[str]) -> Callable[[DataFrame], DataFrame]:
    return lambda df: df.filter(~df[col].isin(list(allowed)) & df[col].isNotNull())


# מריץ את כל הבדיקות, מתעד, ורק בסוף זורק שגיאה, כדי שהיומן יכיל את כל התוצאות.
def run_checks(
    spark: SparkSession,
    df: DataFrame,
    checks: list[Check],
    table_name: str,
    dq_log_path: str | None = None,
    fail_on_error: bool = True,
) -> list[CheckResult]:
    total = df.count()
    results: list[CheckResult] = []

    for check in checks:
        failing = check.predicate(df)
        failing_count = failing.count()
        failure_ratio = failing_count / total if total else 0.0
        results.append(
            CheckResult(
                check_name=check.name,
                description=check.description,
                severity=check.severity,
                failing_rows=failing_count,
                total_rows=total,
                # הבדיקה עוברת אם היא מתחת לאחוז או מתחת לרצפה.
                passed=(failure_ratio <= check.max_failure_ratio or failing_count <= check.max_failing_rows),
                max_failure_ratio=check.max_failure_ratio,
            )
        )

    if dq_log_path:
        log_results(spark, results, table_name, dq_log_path)

    failed_errors = [r for r in results if not r.passed and r.severity == "error"]
    if fail_on_error and failed_errors:
        summary = "; ".join(f"{r.check_name} ({r.failing_rows}/{r.total_rows} rows failed)" for r in failed_errors)
        raise DataQualityError(f"Data quality checks failed for '{table_name}': {summary}")

    return results


# מוסיף (append) את התוצאות לטבלת היומן. ההיסטוריה לא נמחקת, ואפשר לבנות עליה דוח.
def log_results(spark: SparkSession, results: list[CheckResult], table_name: str, dq_log_path: str) -> None:
    """Append check results to the DQ log table (one row per check per run)."""
    run_ts = datetime.now(UTC).isoformat()
    rows = [
        (
            table_name,
            r.check_name,
            r.description,
            r.severity,
            r.failing_rows,
            r.total_rows,
            r.passed,
            r.max_failure_ratio,
            run_ts,
            RUN_ID,
        )
        for r in results
    ]
    log_df = spark.createDataFrame(
        rows,
        schema="table_name string, check_name string, description string, severity string, "
        "failing_rows long, total_rows long, passed boolean, max_failure_ratio double, "
        "run_timestamp string, run_id string",
    )
    write_delta(log_df, dq_log_path, mode="append", merge_schema=True)


# בדיקות על המבנה: עמודת חובה חסרה עוצרת, ועמודה חדשה רק מזהירה.
def check_schema_drift(
    spark: SparkSession,
    missing_required: tuple[str, ...],
    unexpected: tuple[str, ...],
    table_name: str,
    dq_log_path: str | None,
    total_rows: int,
) -> list[CheckResult]:
    """Schema-level checks: a missing required column stops the run, a new column warns."""
    results = [
        CheckResult(
            "schema_required_columns_present",
            "missing required columns: " + (", ".join(missing_required) or "none"),
            "error",
            total_rows if missing_required else 0,
            total_rows,
            not missing_required,
        ),
        CheckResult(
            "schema_no_unexpected_columns",
            "new columns not in the contract: " + (", ".join(unexpected) or "none"),
            "warn",
            0,
            total_rows,
            not unexpected,
        ),
    ]
    if dq_log_path:
        log_results(spark, results, table_name, dq_log_path)
    if missing_required:
        raise DataQualityError(f"Schema drift in '{table_name}': required columns missing: {missing_required}")
    return results
