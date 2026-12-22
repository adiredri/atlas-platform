# מה הקובץ: אירועי גביית פרמיה: פענוח, הסרת כפילויות והמרה לדולר.
# למה הוא כאן: עמלה צריכה להתבסס על כסף שנגבה בפועל.
# מה נכנס: bronze payment_events ו-silver fx_rates_daily.
# מה יוצא: silver fact_premium_collections, ושורות שבורות להסגר.
# at-least-once: אותו אירוע יכול להגיע פעמיים, ו-MERGE שרק מוסיף מתעלם מהשני.

"""Silver fact_premium_collections: gateway events parsed, deduplicated and priced in USD.

Edge cases, each handled where it is cheapest:

* **Malformed lines** (a truncated JSON line): ``from_json`` can't produce an event_id, so
  the line goes to ``quarantine_payment_events`` with its raw text, instead of failing
  the run or disappearing. A spike of them fails the DQ check.
* **Schema evolution**: the gateway adds a field (``risk_score``). Parsing uses the contract
  schema, so the new field is ignored here, logged as a schema-drift warning, and still
  sits in Bronze's raw text if we decide to use it later.
* **At-least-once delivery**: the same event_id arrives twice, in one file or across days.
  Within a batch the first ingested copy wins; across batches an insert-only MERGE makes a
  redelivery a no-op (events are immutable: the first version is the truth).
* **Late events**: yesterday's event in today's file. Nothing special is needed: the row
  carries its own ``occurred_at`` and ``billing_period``, so it lands in the right period.
* **Multi-currency**: each event is converted with the latest official rate on or before
  its day (as-of join, see ``fx_rates_daily.as_of_rates``). The rate used is stored on the
  row, so the USD figure is reproducible and auditable even after rates are restated.
"""

from __future__ import annotations

from pyspark.sql import DataFrame, SparkSession
from pyspark.sql import functions as F
from pyspark.sql.window import Window

from commissions_pipeline.contracts.contract import load_contract
from commissions_pipeline.dq.expectations import Check, check_schema_drift, in_set, not_null, positive, run_checks
from commissions_pipeline.sources.layout import QUOTE_CURRENCIES
from commissions_pipeline.transformations._incremental import WATERMARK_COL, read_new_bronze
from commissions_pipeline.transformations.fx_rates_daily import as_of_rates
from commissions_pipeline.utils.delta_helpers import insert_new_keys, table_exists, write_delta
from commissions_pipeline.utils.tables import read_delta, table_ref

# שמות, סוגי אירועים ומבנה ה-JSON הצפוי.
TABLE = "fact_premium_collections"
SOURCE = "payment_events"
EVENT_TYPES = {"premium.charged", "premium.failed", "premium.refunded"}
EVENT_SCHEMA = (
    "event_id string, event_type string, occurred_at string, gateway_reference string, "
    "payload struct<policy_id: string, customer_id: string, billing_period: string, "
    "amount: struct<value: string, currency: string>, failure_reason: string>"
)
KNOWN_TOP_LEVEL_KEYS = {"event_id", "event_type", "occurred_at", "gateway_reference", "payload"}
# מותר עד אחוז אחד או 3 שורות שבורות.
MAX_MALFORMED_RATIO, MAX_MALFORMED_ROWS = 0.01, 3


# מחזיר שורות תקינות ושורות שלא ניתן לפענח.
def parse(bronze: DataFrame) -> tuple[DataFrame, DataFrame]:
    """(parsed events in contract shape, malformed raw lines)."""
    parsed = bronze.withColumn("e", F.from_json("_raw", EVENT_SCHEMA))
    bad = parsed.filter(F.col("e").isNull() | F.col("e.event_id").isNull()).select(
        "_raw", "_source_file", F.col("_ingested_at").alias(WATERMARK_COL)
    )
    good = parsed.filter(F.col("e.event_id").isNotNull()).select(
        F.col("e.event_id").alias("event_id"),
        F.col("e.event_type").alias("event_type"),
        F.to_timestamp("e.occurred_at").alias("occurred_at"),
        F.col("e.gateway_reference").alias("gateway_reference"),
        F.col("e.payload.policy_id").alias("policy_id"),
        F.col("e.payload.customer_id").alias("customer_id"),
        F.col("e.payload.billing_period").alias("billing_period"),
        F.col("e.payload.amount.value").cast("double").alias("amount"),
        F.upper(F.col("e.payload.amount.currency")).alias("currency"),
        F.col("e.payload.failure_reason").alias("failure_reason"),
        "_source_file",
        F.col("_ingested_at").alias(WATERMARK_COL),
    )
    return good, bad


# שדות חדשים שהשער הוסיף ולא ידענו עליהם.
def unexpected_keys(bronze: DataFrame) -> list[str]:
    keys = bronze.select(F.explode(F.json_object_keys("_raw")).alias("k")).distinct().collect()
    return sorted({r["k"] for r in keys} - KNOWN_TOP_LEVEL_KEYS)


# בתוך האצווה, ההעתק שנקלט ראשון מנצח.
def dedup(events: DataFrame) -> DataFrame:
    first = Window.partitionBy("event_id").orderBy(F.col(WATERMARK_COL).asc(), F.col("_source_file").asc())
    return events.withColumn("_rn", F.row_number().over(first)).filter("_rn = 1").drop("_rn")


# המרה לדולר לפי השער האחרון עד אותו יום. החזר כספי נספר במינוס, וכישלון באפס.
def price(events: DataFrame, fx: DataFrame | None) -> DataFrame:
    events = events.withColumn("event_date", F.to_date("occurred_at"))
    if fx is None:
        fx = events.sparkSession.createDataFrame(
            [], "rate_date date, quote_currency string, rate double, provider string"
        )
    priced = as_of_rates(fx, events, "event_date", "currency")
    sign = (
        F.when(F.col("event_type") == "premium.charged", 1)
        .when(F.col("event_type") == "premium.refunded", -1)
        .otherwise(0)
    )
    return priced.withColumn("amount_usd", F.round(F.col("amount") / F.col("fx_rate"), 2)).withColumn(
        "net_collected_usd", F.round(sign * F.col("amount_usd"), 2)
    )


# הזרימה המלאה: קריאה, בדיקות, הסגר, תמחור וכתיבה.
def run(spark: SparkSession, bronze_dir: str, silver_dir: str, full_refresh: bool = False) -> DataFrame | None:
    if not table_exists(spark, table_ref(bronze_dir, SOURCE)):
        print(f"{SOURCE}: no Bronze table yet, skipping")
        return None
    target = table_ref(silver_dir, TABLE)
    dq_log = table_ref(silver_dir, "_dq_log")
    bronze = read_new_bronze(spark, bronze_dir, SOURCE, target, full_refresh)
    if not bronze.take(1):
        print(f"{SOURCE}: no new events")
        return None

    # schema evolution נרשם כאזהרה, והשדה נשאר בטקסט הגולמי של Bronze.
    new_keys = unexpected_keys(bronze)
    if new_keys:
        check_schema_drift(spark, (), tuple(new_keys), TABLE, dq_log, bronze.count())

    good, bad = parse(bronze)
    run_checks(
        spark,
        bronze,
        [
            Check(
                "event_parseable",
                f"every line is a valid event (malformed lines are quarantined; fails above "
                f"{MAX_MALFORMED_RATIO:.0%} of lines)",
                lambda d: parse(d)[1],
                max_failure_ratio=MAX_MALFORMED_RATIO,
                max_failing_rows=MAX_MALFORMED_ROWS,
            )
        ],
        table_name=TABLE,
        dq_log_path=dq_log,
    )
    if bad.take(1):
        write_delta(bad, table_ref(silver_dir, "_quarantine/payment_events"), mode="append")

    fx_ref = table_ref(silver_dir, "fx_rates_daily")
    fx = read_delta(spark, fx_ref) if table_exists(spark, fx_ref) else None
    contract = load_contract(SOURCE)
    df = price(dedup(good), fx)

    run_checks(
        spark,
        df,
        [
            Check("event_id_not_null", "event_id must never be null", not_null("event_id")),
            Check("policy_id_not_null", "every event names a policy", not_null("policy_id")),
            Check("event_type_valid", "known event types only", in_set("event_type", EVENT_TYPES)),
            Check(
                "currency_valid", "currency is USD or a quoted currency", in_set("currency", {"USD", *QUOTE_CURRENCIES})
            ),
            Check("amount_positive", "event amounts are positive", positive("amount")),
            Check(
                "fx_rate_found", "every event could be converted to USD", lambda d: d.filter(F.col("fx_rate").isNull())
            ),
            Check(
                "fx_rate_fresh",
                "conversion used a rate at most 4 days old (weekend + holiday)",
                lambda d: d.filter(F.col("fx_age_days") > 4),
                severity="warn",
            ),
        ],
        table_name=TABLE,
        dq_log_path=dq_log,
    )

    out = df.select(
        *contract.column_names,
        "event_date",
        "fx_rate",
        "fx_rate_date",
        "fx_provider",
        "fx_age_days",
        "amount_usd",
        "net_collected_usd",
        "_source_file",
        WATERMARK_COL,
    )
    # אירוע לא משתנה, ולכן רק מוסיפים מפתחות חדשים.
    if full_refresh:
        write_delta(out, target, mode="overwrite", partition_by=["billing_period"])
    else:
        insert_new_keys(spark, out, target, ["event_id"], partition_by=["billing_period"])
    return out
