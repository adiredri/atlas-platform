# מה הקובץ: אותה זרימה Bronze, Silver, Gold, אבל כ-Lakeflow Declarative Pipeline (בעבר DLT).
# למה הוא כאן: כדי להשוות בין כתיבה ידנית של כל מנגנון לבין הצהרה (declarative) שבה Databricks מריץ.
# מה נכנס: קבצים מאזור הנחיתה, ושלוש הגדרות מ-resources/pipelines.yml.
# מה יוצא: טבלאות Bronze, Silver ו-Gold בסכמת היעד.

"""The same Bronze -> Silver -> Gold flow as a Lakeflow Declarative Pipeline (formerly DLT).

The job-based pipeline (src/commissions_pipeline) spells every mechanism out by hand:
file manifest, watermark, dedup, MERGE, DQ log. Here we *declare* the tables and let
Databricks run them. ADR 0009 compares the two. What maps to what:

| Hand-written (job)                       | Declarative (this file)                         |
|------------------------------------------|-------------------------------------------------|
| file manifest `_ingest_log`              | Auto Loader checkpoint (`cloudFiles`)           |
| mergeSchema + drift checks               | `schemaEvolutionMode=rescue` + `_rescued_data`  |
| watermark + dedup + MERGE only-if-newer  | `create_auto_cdc_flow(sequence_by=...)`         |
| `run_checks` + `_dq_log`                 | `@dp.expect_*` + the pipeline event log         |
| quarantine tables                        | inverse-filter quarantine streaming tables      |
| task ordering in the job YAML            | inferred from table dependencies                |

Business logic is NOT duplicated: contracts, conform() and the Gold transforms are
imported from the commissions_pipeline package (synced with the bundle).

Pipeline configuration (set in resources/pipelines.yml):
  commissions.src_path      workspace path of the bundle's src/ folder
  commissions.landing_path  /Volumes/<catalog>/<schema>/landing/raw
  commissions.target        <catalog>.<schema> this pipeline publishes to
"""

import sys

from pyspark import pipelines as dp
from pyspark.sql import functions as F

# `spark` is provided by the pipeline runtime.
# מוסיף את src לנתיב, כדי לייבא את אותה לוגיקה עסקית ולא לשכפל אותה.
sys.path.insert(0, spark.conf.get("commissions.src_path"))

from commissions_pipeline.aggregations import (
    agent_commission_summary,
    chargeback_exposure,
    late_adjustments,
    payment_run_summary,
    reconciliation_report,
)
from commissions_pipeline.contracts.contract import conform, load_contract
from commissions_pipeline.transformations import dim_agent as dim_agent_job
from commissions_pipeline.transformations._incremental import landed_month

# ההגדרות של ה-pipeline.
LANDING = spark.conf.get("commissions.landing_path")
TARGET = spark.conf.get("commissions.target")

# מקורות אינקרמנטליים מול טבלאות ייחוס.
INCREMENTAL = {
    # source name: (silver table, pay-period date column or None)
    "commission_transactions": ("fact_commission_transactions", "transaction_date"),
    "chargebacks": ("fact_chargebacks", "chargeback_date"),
    "payments": ("fact_payments", None),
    "policies": ("dim_policy", None),
}
REFERENCE = ["agencies", "agents", "agent_tier_history", "products", "commission_plans"]


# --------------------------------------------------------------------------- Bronze
# טבלת streaming עם Auto Loader. drift נאסף בעמודה _rescued_data ולא מפיל.
def _bronze_stream(source: str):
    @dp.table(
        name=f"bronze_{source}",
        comment=f"Raw {source} files via Auto Loader, all strings, plus lineage.",
        table_properties={"quality": "bronze"},
    )
    def _bronze():
        return (
            spark.readStream.format("cloudFiles")
            .option("cloudFiles.format", "csv")
            .option("header", "true")
            .option("cloudFiles.inferColumnTypes", "false")  # strings, like the job (ADR 0007)
            .option("cloudFiles.schemaEvolutionMode", "rescue")  # drift lands in _rescued_data
            .load(f"{LANDING}/{source}")
            .withColumn("_ingested_at", F.current_timestamp())
            .withColumn("_source_file", F.col("_metadata.file_path"))
        )


# materialized view (תצוגה ממומשת): שומרת רק את הצילום האחרון.
def _bronze_snapshot(source: str):
    @dp.materialized_view(
        name=f"bronze_{source}", comment=f"Latest full snapshot of {source}.", table_properties={"quality": "bronze"}
    )
    def _snapshot():
        df = (
            spark.read.option("header", "true")
            .csv(f"{LANDING}/reference/{source}")
            .withColumn("_source_file", F.col("_metadata.file_path"))
            .withColumn("_ingested_at", F.current_timestamp())
        )
        # the CSV reader exposes the `full_load_date=` folder as a partition column
        latest = df.agg(F.max("full_load_date").alias("d"))
        return df.join(latest, df.full_load_date == latest.d).drop("d", "full_load_date")


# יוצר טבלה לכל מקור בלולאה.
for _s in INCREMENTAL:
    _bronze_stream(_s)
for _s in REFERENCE:
    _bronze_snapshot(_s)


# --------------------------------------------------------------------------- Silver
# בונה טבלת Silver: המרה, expectations (ציפיות איכות), הסגר ו-CDC אוטומטי.
def _silver_fact(source: str, table: str, date_col: str | None):
    contract = load_contract(source)
    pk = list(contract.primary_key)
    valid = {f"{c}_present": f"{c} IS NOT NULL" for c in contract.required_columns}
    if source == "commission_transactions":
        valid["commission_amount_positive"] = "commission_amount > 0"
    if source == "policies":
        valid["annual_premium_positive"] = "annual_premium > 0"
    is_valid = " AND ".join(f"({v})" for v in valid.values())

    @dp.temporary_view(name=f"{table}_conformed")
    def _conformed():
        df = conform(
            spark.readStream.table(f"bronze_{source}"), contract, keep=("_ingested_at", "_source_file")
        ).withColumnRenamed("_ingested_at", "_bronze_ingested_at")
        if date_col:
            df = df.withColumn("pay_period", F.date_format(date_col, "yyyy-MM"))
            df = df.withColumn("landed_month", landed_month())
        return df

    # שורות שנכשלות נזרקות כאן ונספרות ביומן האירועים.
    @dp.temporary_view(name=f"{table}_valid")
    @dp.expect_all_or_drop(valid)  # failing rows are dropped here and counted in the event log
    def _valid():
        return spark.readStream.table(f"{table}_conformed")

    # השורות שנכשלו נשמרות בטבלה נפרדת.
    @dp.table(name=f"quarantine_{table}", comment=f"Rows of {source} that failed expectations.")
    def _quarantine():
        return spark.readStream.table(f"{table}_conformed").filter(f"NOT ({is_valid}) OR ({is_valid}) IS NULL")

    # AUTO CDC = dedup + out-of-order handling + MERGE, declared instead of hand-written.
    dp.create_streaming_table(name=table, comment=f"Silver {source}, one row per {pk}.")
    dp.create_auto_cdc_flow(
        target=table,
        source=f"{table}_valid",
        keys=pk,
        sequence_by=F.struct("_bronze_ingested_at", "_source_file"),
        stored_as_scd_type=1,
    )


for _s, (_t, _d) in INCREMENTAL.items():
    _silver_fact(_s, _t, _d)


# ממדי ייחוס כ-materialized views.
@dp.materialized_view(name="dim_agency")
@dp.expect_or_fail("agency_id_present", "agency_id IS NOT NULL")
def dim_agency():
    return conform(spark.read.table("bronze_agencies"), load_contract("agencies")).dropDuplicates(["agency_id"])


# אותה פונקציה build של ה-job.
@dp.materialized_view(name="dim_agent", comment="One row per agent per tier period.")
@dp.expect_or_fail("agent_id_present", "agent_id IS NOT NULL")
def dim_agent():
    # same logic as the job, fed from this pipeline's Bronze tables
    return dim_agent_job.build(spark.read.table("bronze_agents"), spark.read.table("bronze_agent_tier_history"))


# --------------------------------------------------------------------------- Gold
# Gold transforms read `<TARGET>.<table>`; inside the pipeline those names resolve to the
# Silver tables declared above, so the dependency graph is inferred automatically.
# טבלאות Gold: קוראות לאותן פונקציות transform, ו-Databricks מסיק לבד את התלויות.
@dp.materialized_view(name="agent_commission_summary", table_properties={"quality": "gold"})
def gold_agent_commission_summary():
    return agent_commission_summary.transform(spark, TARGET)


@dp.materialized_view(name="late_adjustments", table_properties={"quality": "gold"})
def gold_late_adjustments():
    return late_adjustments.transform(spark, TARGET)


# expect מתעד הפרות בלי לעצור את הריצה.
@dp.materialized_view(name="reconciliation_report", table_properties={"quality": "gold"})
@dp.expect("no_unexplained_breaks", "reconciliation_status IN ('MATCHED', 'LATE_ARRIVAL', 'NOT_DUE')")
def gold_reconciliation_report():
    return reconciliation_report.transform(spark, TARGET, TARGET)


@dp.materialized_view(name="chargeback_exposure", table_properties={"quality": "gold"})
def gold_chargeback_exposure():
    return chargeback_exposure.transform(spark, TARGET)


@dp.materialized_view(name="payment_run_summary", table_properties={"quality": "gold"})
def gold_payment_run_summary():
    return payment_run_summary.transform(spark, TARGET)
