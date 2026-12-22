# מה הקובץ: בדיקות של סף הכשל המותר (failure ratio).
# למה הוא כאן: מוודאות שזרזיף של שורות רעות עובר ושקפיצה עוצרת.

"""Tests for the max_failure_ratio tolerance on DQ checks, and for where the checks run.

Regression: the commission-sign and premium-null checks used to run on the
already-filtered "clean" rows, so they could never fail. They now run on all
incoming rows and fail only when the quarantined share exceeds a threshold.
"""

import pytest
from pyspark.sql import functions as F

from commissions_pipeline.dq.expectations import Check, DataQualityError, positive, run_checks
from commissions_pipeline.transformations import fact_commission_transactions


# מתחת לסף: עובר.
def test_failure_ratio_within_tolerance_passes(spark):
    df = spark.createDataFrame([(i, 10.0 if i else -1.0) for i in range(100)], ["id", "amount"])
    results = run_checks(
        spark,
        df,
        [Check("amount_positive", "1 bad row of 100", positive("amount"), max_failure_ratio=0.02)],
        table_name="t",
    )
    assert results[0].failing_rows == 1
    assert results[0].passed


# מעל הסף: נכשל.
def test_failure_ratio_above_tolerance_raises(spark):
    df = spark.createDataFrame([(i, -1.0 if i < 5 else 10.0) for i in range(100)], ["id", "amount"])
    with pytest.raises(DataQualityError):
        run_checks(
            spark,
            df,
            [Check("amount_positive", "5 of 100", positive("amount"), max_failure_ratio=0.02)],
            table_name="t",
        )


# הסף נרשם ביומן.
def test_dq_log_records_tolerance(spark, tmp_path):
    df = spark.createDataFrame([(1, 10.0)], ["id", "amount"])
    log = f"{tmp_path}/_dq_log"
    run_checks(
        spark,
        df,
        [Check("amount_positive", "d", positive("amount"), max_failure_ratio=0.05)],
        table_name="t",
        dq_log_path=log,
    )
    row = spark.read.format("delta").load(log).collect()[0]
    assert row["max_failure_ratio"] == 0.05 and row["passed"]


# כותב עסקאות תקינות ורעות לבדיקה.
def _write_bronze_txns(spark, tmp_path, n_good: int, n_bad: int) -> str:
    rows = [
        (f"T{i:04d}", f"P{i}", "AGT1", "AUTO", "New Business", "2025-01-15", 100.0, 0.1, 10.0) for i in range(n_good)
    ] + [(f"B{i:04d}", f"P{i}", "AGT1", "AUTO", "New Business", "2025-01-15", 100.0, 0.1, -10.0) for i in range(n_bad)]
    cols = [
        "transaction_id",
        "policy_id",
        "agent_id",
        "product_id",
        "transaction_type",
        "transaction_date",
        "premium_amount",
        "commission_rate",
        "commission_amount",
    ]
    df = spark.createDataFrame(rows, cols).withColumn("_ingested_at", F.current_timestamp())
    df = df.withColumn("_source_file", F.lit("test.csv"))
    df.write.format("delta").mode("overwrite").save(f"{tmp_path}/bronze/commission_transactions")
    return f"{tmp_path}/bronze"


# הבדיקה באמת יכולה להיכשל ואינה טאוטולוגיה (תמיד נכונה).
def test_commission_sign_check_is_not_a_tautology(spark, tmp_path):
    """10% sign-flipped rows must stop the pipeline instead of being silently quarantined."""
    bronze = _write_bronze_txns(spark, tmp_path, n_good=90, n_bad=10)
    with pytest.raises(DataQualityError, match="commission_amount_positive"):
        fact_commission_transactions.run(spark, bronze, f"{tmp_path}/silver")


# מעט שורות רעות עוברות להסגר ונרשמות.
def test_small_share_of_bad_rows_is_quarantined_and_logged(spark, tmp_path):
    bronze = _write_bronze_txns(spark, tmp_path, n_good=999, n_bad=1)
    silver = f"{tmp_path}/silver"
    clean = fact_commission_transactions.run(spark, bronze, silver)

    assert clean.count() == 999
    assert spark.read.format("delta").load(f"{silver}/_quarantine/fact_commission_transactions").count() == 1
    log = spark.read.format("delta").load(f"{silver}/_dq_log")
    sign = log.filter("check_name = 'commission_amount_positive'").collect()[0]
    assert sign["failing_rows"] == 1 and sign["total_rows"] == 1000 and sign["passed"]
