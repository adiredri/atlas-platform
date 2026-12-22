# מה הקובץ: טבלת pipeline_health: האם אפשר לסמוך על המספרים של היום.
# למה הוא כאן: הדבר הראשון שמהנדס תורן (on-call) בודק.
# מה נכנס: Bronze, יומן האיכות והחוזים.
# מה יוצא: gold pipeline_health, שורה לכל מקור.
# הסטטוסים: FAILING כשל איכות, STALE לא עדכני, WARN אזהרה, OK תקין, NO_DATA עוד לא הגיע.

"""Gold pipeline_health: one row per source feed, answering "can I trust today's numbers?".

For each source it reports freshness against the contract's SLA, how much the latest run
ingested, and the latest data-quality outcome for the Silver table it feeds. It is the
table an on-call engineer (or an alert) looks at first, and the data behind the
operations page of the dashboard (sql/dashboard/).

Status rules, worst wins:
  FAILING  an error-severity DQ check failed in the latest run
  STALE    nothing ingested for longer than the contract's freshness_sla_hours
  WARN     a warn-severity check failed (e.g. new unexpected column, schema drift)
  OK       otherwise
  NO_DATA  the source has a contract but has never delivered (e.g. before its first run)
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone

from pyspark.sql import DataFrame, SparkSession
from pyspark.sql import functions as F

from commissions_pipeline.config import PATHS
from commissions_pipeline.contracts.contract import all_contracts
from commissions_pipeline.governance.policies import SILVER_TABLE_FOR_SOURCE
from commissions_pipeline.utils.delta_helpers import table_exists, write_delta
from commissions_pipeline.utils.spark_session import get_spark
from commissions_pipeline.utils.tables import read_delta, table_ref

# איזו טבלת Silver מוזנת מכל מקור.
SILVER_FOR = {**SILVER_TABLE_FOR_SOURCE, "agent_tier_history": "dim_agent"}
SILVER_FOR.update({"products": "dim_product", "commission_plans": "dim_commission_plan"})


# כמה כשלים ואזהרות היו בריצת האיכות האחרונה.
def _latest_dq(spark: SparkSession, silver_dir: str) -> dict[str, tuple[int, int]]:
    """silver table -> (failed error checks, failed warn checks) in the latest DQ run."""
    ref = table_ref(silver_dir, "_dq_log")
    if not table_exists(spark, ref):
        return {}
    log = read_delta(spark, ref)
    latest = log.orderBy(F.col("run_timestamp").desc()).select("run_id").first()
    if latest is None:
        return {}
    rows = (
        log.filter((F.col("run_id") == latest["run_id"]) & ~F.col("passed"))
        .groupBy("table_name")
        .agg(
            F.sum(F.when(F.col("severity") == "error", 1).otherwise(0)).alias("err"),
            F.sum(F.when(F.col("severity") == "warn", 1).otherwise(0)).alias("warn"),
        )
        .collect()
    )
    return {r["table_name"]: (int(r["err"]), int(r["warn"])) for r in rows}


# לכל מקור מחשבים עדכניות, כמות ואיכות.
def transform(
    spark: SparkSession, bronze_dir: str = PATHS.bronze, silver_dir: str = PATHS.silver, now: datetime | None = None
) -> DataFrame:
    now = now or datetime.now(timezone.utc)
    dq = _latest_dq(spark, silver_dir)
    rows = []
    for c in all_contracts():
        ref = table_ref(bronze_dir, c.name)
        last_ingest, rows_last_run, total = None, 0, 0
        exists = table_exists(spark, ref)
        if exists:
            b = read_delta(spark, ref)
            stats = b.agg(
                F.max("_ingested_at").alias("last"),
                F.max_by("_ingest_run_id", "_ingested_at").alias("run"),
                F.count(F.lit(1)).alias("n"),
            ).first()
            last_ingest, total = stats["last"], stats["n"]
            if stats["run"] is not None:
                rows_last_run = b.filter(F.col("_ingest_run_id") == stats["run"]).count()
        if last_ingest is not None and last_ingest.tzinfo is None:
            last_ingest = last_ingest.replace(tzinfo=timezone.utc)
        hours = (now - last_ingest).total_seconds() / 3600 if last_ingest else None
        silver = SILVER_FOR.get(c.name, c.name)
        err, warn = dq.get(silver, (0, 0))
        # לא עדכני אם עבר יותר זמן ממה שהחוזה מבטיח.
        stale = hours is None or hours > c.freshness_sla_hours
        status = (
            "NO_DATA"  # source onboarded in code but never delivered yet
            if not exists
            else "FAILING" if err else "STALE" if stale else "WARN" if warn else "OK"
        )
        rows.append(
            (
                c.name,
                c.owner,
                c.load_type,
                c.freshness_sla_hours,
                last_ingest,
                None if hours is None else round(hours, 2),
                int(rows_last_run),
                int(total),
                silver,
                err,
                warn,
                status,
                now,
            )
        )
    return spark.createDataFrame(
        rows,
        "source string, owner string, load_type string, freshness_sla_hours int, "
        "last_ingested_at timestamp, hours_since_ingest double, rows_last_run long, "
        "bronze_rows long, silver_table string, dq_errors_latest_run int, "
        "dq_warnings_latest_run int, status string, checked_at timestamp",
    )


# כתיבת הטבלה.
def run(
    spark: SparkSession, bronze_dir: str = PATHS.bronze, silver_dir: str = PATHS.silver, gold_dir: str = PATHS.gold
) -> DataFrame:
    df = transform(spark, bronze_dir, silver_dir)
    write_delta(df, table_ref(gold_dir, "pipeline_health"), mode="overwrite")
    return df


# מדפיס תמונת מצב קצרה.
def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bronze-dir", default=PATHS.bronze)
    parser.add_argument("--silver-dir", default=PATHS.silver)
    parser.add_argument("--gold-dir", default=PATHS.gold)
    args = parser.parse_args(argv)
    spark = get_spark("pipeline-health")
    df = run(spark, args.bronze_dir, args.silver_dir, args.gold_dir)
    df.select("source", "status", "hours_since_ingest", "rows_last_run").show(truncate=False)


if __name__ == "__main__":
    main()
