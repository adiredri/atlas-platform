# מה הקובץ: התאמה (reconciliation) בין מה שמערכת הפוליסות ציפתה לגבות לבין מה שנגבה.
# למה הוא כאן: בטוח לשלם עמלה רק על פרמיה שבאמת נגבתה.
# מה נכנס: silver dim_policy ו-fact_premium_collections.
# מה יוצא: gold premium_collection_recon, עם סטטוס לכל פוליסה וחודש.

"""Gold premium_collection_recon: does what the gateway collected match what PAS billed?

A cross-system reconciliation. The Policy Admin System says what each policy should pay
per month (annual premium / 12, due on the policy's start day); the payments gateway says
what was actually charged, in the customer's currency. Commission is only safe to pay on
premium that was really collected, so finance wants every mismatch explained.

One row per (policy, billing period) seen by either system. Status:

  MATCHED            collected within tolerance of expected (1 cent USD; 2% FX tolerance)
  SHORT / OVER       collected less / more than expected
  FAILED             only failed charge attempts (card declined, ...): lapse risk
  REFUNDED           charged and then refunded in full
  NOT_BILLED         PAS expected a charge in the observed window, the gateway has none
  UNEXPECTED_CHARGE  charged a policy PAS didn't expect to bill (e.g. already cancelled)
  ORPHAN_EVENT       the gateway charged a policy_id PAS doesn't know at all

"Expected" is only evaluated inside the window the gateway feed actually covers (first to
last event day of each month). Otherwise every policy billed before the feed went live
would show as NOT_BILLED: a classic false positive when a new source is onboarded.
"""

from __future__ import annotations

from pyspark.sql import DataFrame, SparkSession
from pyspark.sql import functions as F

from commissions_pipeline.config import PATHS
from commissions_pipeline.utils.delta_helpers import table_exists, write_delta
from commissions_pipeline.utils.tables import read_delta, table_ref

TABLE = "premium_collection_recon"
# סטייה של 2 אחוזים בגלל שער מטבע היא תקינה.
FX_TOLERANCE = 0.02  # conversions at different rates/rounding legitimately differ a little


def build(policies: DataFrame, collections: DataFrame) -> DataFrame:
    # מסכמים את הגביות לכל פוליסה וחודש חיוב.
    coll = collections.groupBy("policy_id", "billing_period").agg(
        F.round(F.sum("net_collected_usd"), 2).alias("collected_usd"),
        F.sum(F.when(F.col("event_type") == "premium.charged", 1).otherwise(0)).alias("charges"),
        F.sum(F.when(F.col("event_type") == "premium.failed", 1).otherwise(0)).alias("failures"),
        F.sum(F.when(F.col("event_type") == "premium.refunded", 1).otherwise(0)).alias("refunds"),
        F.first("currency").alias("currency"),
        F.max("event_date").alias("last_event_date"),
    )

    # Coverage window per month: from the first day the gateway *delivered* a file (its
    # folder date) to the last event day. Using the first event date instead would be
    # wrong: the first file also carries yesterday's late events, which would make the
    # whole of yesterday look covered and flag hundreds of policies as NOT_BILLED.
    # חלון הכיסוי: בודקים רק ימים שהשער באמת שלח עליהם נתונים, כדי לא לייצר התרעות שווא.
    delivered = F.to_date(F.regexp_extract("_source_file", r"date=(\d{4}-\d{2}-\d{2})", 1))
    window = collections.groupBy("billing_period").agg(
        F.coalesce(F.min(delivered), F.min("event_date")).alias("feed_from"), F.max("event_date").alias("feed_to")
    )
    # מתי החיוב היה צריך להיעשות (due date), כולל חודשים קצרים.
    start = F.to_date("policy_start_date")
    month_start = F.to_date(F.concat(F.col("billing_period"), F.lit("-01")))
    due = F.date_add(month_start, F.least(F.dayofmonth(start), F.dayofmonth(F.last_day(month_start))) - 1)
    billable = F.col("policy_status").isin("Active", "Renewed")
    expected = (
        policies.filter(billable)
        .crossJoin(window)
        .withColumn("due_date", due)
        .filter((start <= F.col("due_date")) & F.col("due_date").between(F.col("feed_from"), F.col("feed_to")))
        .select("policy_id", "billing_period", "due_date", F.lit(True).alias("_in_window"))
    )

    # כל הפוליסות שמוכרות לנו, גם לא פעילות.
    known = policies.select(
        "policy_id",
        "agent_id",
        F.lit(True).alias("_known"),
        billable.alias("_billable"),
        F.round(F.col("annual_premium") / 12, 2).alias("_installment"),
    )
    # full_outer: צריך לראות גם ציפייה בלי גביה וגם גביה בלי ציפייה.
    df = (
        expected.join(coll, ["policy_id", "billing_period"], "full_outer").join(known, "policy_id", "left")
        # a charge outside the window (e.g. a late event from before the feed started) is
        # still compared with the policy's installment, it just can't be NOT_BILLED
        .withColumn("expected_usd", F.when(F.col("_billable"), F.col("_installment")))
    )

    # ההפרש והסבילות (tolerance).
    diff = F.col("collected_usd") - F.col("expected_usd")
    tolerance = F.greatest(
        F.lit(0.01),
        F.when(F.col("currency") == "USD", F.lit(0.0)).otherwise(F.abs(F.col("expected_usd")) * FX_TOLERANCE),
    )
    # סדר התנאים חשוב: התנאי הראשון שמתקיים קובע את הסטטוס.
    status = (
        F.when(F.col("_known").isNull(), "ORPHAN_EVENT")
        .when(~F.col("_billable") & (F.col("charges") > 0), "UNEXPECTED_CHARGE")
        .when(~F.col("_billable"), "FAILED")
        .when(F.col("charges").isNull(), "NOT_BILLED")
        .when((F.col("charges") == 0) & (F.col("failures") > 0), "FAILED")
        .when((F.col("refunds") > 0) & (F.abs(F.col("collected_usd")) <= 0.01), "REFUNDED")
        .when(F.abs(diff) <= tolerance, "MATCHED")
        .when(diff < 0, "SHORT")
        .otherwise("OVER")
    )
    return df.select(
        "billing_period",
        "policy_id",
        "agent_id",
        "due_date",
        F.coalesce("_in_window", F.lit(False)).alias("in_coverage_window"),
        "expected_usd",
        F.coalesce("collected_usd", F.lit(0.0)).alias("collected_usd"),
        F.round(F.coalesce("collected_usd", F.lit(0.0)) - F.coalesce("expected_usd", F.lit(0.0)), 2).alias(
            "difference_usd"
        ),
        "currency",
        F.coalesce("charges", F.lit(0)).alias("charges"),
        F.coalesce("failures", F.lit(0)).alias("failures"),
        F.coalesce("refunds", F.lit(0)).alias("refunds"),
        "last_event_date",
        status.alias("recon_status"),
    )


def run(spark: SparkSession, silver_dir: str = PATHS.silver, gold_dir: str = PATHS.gold) -> None:
    coll_ref = table_ref(silver_dir, "fact_premium_collections")
    if not table_exists(spark, coll_ref):
        print(f"{TABLE}: no collections yet, skipping")
        return
    df = build(read_delta(spark, table_ref(silver_dir, "dim_policy")), read_delta(spark, coll_ref))
    write_delta(df, table_ref(gold_dir, TABLE), mode="overwrite", partition_by=["billing_period"])
