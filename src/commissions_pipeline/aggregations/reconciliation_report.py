# מה הקובץ: התאמה בין מה שחושב לסוכן לבין מה ששולם בפועל.
# למה הוא כאן: זו הבקרה שתופסת טעות לפני שהסוכן מתלונן או לפני תשלום יתר.
# מה נכנס: gold agent_commission_summary ו-late_adjustments, silver fact_payments.
# מה יוצא: gold reconciliation_report.

"""Gold reconciliation_report: commission engine vs. finance payment system.

Two independent systems compute the same number two different ways: this
pipeline calculates what an agent is *owed* from raw transactions
(agent_commission_summary), while the finance system's payment run records
what was *actually paid* (fact_payments). In any real commissions platform
these should reconcile to the penny every period — this report is the
control that catches it when they don't, before an agent notices a payment
is wrong or finance overpays and can't get the money back.

A period is paid on the 5th of the following month. Until then a calculated amount with no
payment is `NOT_DUE`, not a break. A payment that exists for a month that isn't due yet is
compared like any other, so a premature payment still shows up as a `BREAK`.
"""

from __future__ import annotations

from datetime import date

from pyspark.sql import DataFrame, SparkSession
from pyspark.sql import functions as F

from commissions_pipeline.config import PATHS
from commissions_pipeline.orchestration.check_sources import business_today
from commissions_pipeline.utils.delta_helpers import write_delta
from commissions_pipeline.utils.tables import read_delta, table_ref

# סובלנות של דולר אחד, ותשלום ב-5 בחודש שאחרי.
BREAK_TOLERANCE = 1.00  # dollars — differences within a rounding tolerance aren't flagged
PAYMENT_DAY = 5  # finance pays a month's commissions on this day of the next month


# מחבר את המחושב, את המשולם ואת התיקונים המאוחרים.
def transform(
    spark: SparkSession, silver_dir: str = PATHS.silver, gold_dir: str = PATHS.gold, as_of: date | None = None
) -> DataFrame:
    calculated = read_delta(spark, table_ref(gold_dir, "agent_commission_summary")).select(
        "agent_id", "agent_name", "pay_period", F.col("net_commission").alias("calculated_net_commission")
    )
    paid = read_delta(spark, table_ref(silver_dir, "fact_payments")).select(
        "agent_id", "pay_period", F.col("net_payment_amount").alias("recorded_net_payment"), "payment_status"
    )

    late = (
        read_delta(spark, table_ref(gold_dir, "late_adjustments"))
        .groupBy("agent_id", F.col("original_pay_period").alias("pay_period"))
        .agg(F.round(F.sum("adjustment_amount"), 2).alias("late_arrival_amount"))
    )

    recon = calculated.join(paid, on=["agent_id", "pay_period"], how="full_outer").join(
        late, on=["agent_id", "pay_period"], how="left"
    )
    recon = recon.fillna(0.0, subset=["late_arrival_amount"])
    recon = recon.withColumn(
        "variance",
        F.round(
            F.coalesce("recorded_net_payment", F.lit(0.0)) - F.coalesce("calculated_net_commission", F.lit(0.0)), 2
        ),
    )
    # תקופה שעוד לא הגיע מועד התשלום שלה מסומנת NOT_DUE ולא כפער.
    period_end = F.last_day(F.to_date(F.concat("pay_period", F.lit("-01"))))
    not_due = F.date_add(period_end, PAYMENT_DAY) > F.lit(as_of or business_today())
    # סטטוס: MATCHED תואם, BREAK פער, LATE_ARRIVAL פער שמוסבר על ידי הגעה מאוחרת.
    recon = recon.withColumn(
        "reconciliation_status",
        F.when(F.col("calculated_net_commission").isNull(), "PAID_WITHOUT_CALCULATION").when(
            F.col("recorded_net_payment").isNull() & not_due, "NOT_DUE"
        )
        # finance paid before these rows arrived: the gap is exactly the late amount, and
        # it is already queued in late_adjustments, so it's explained rather than a break
        .when(
            (F.col("late_arrival_amount") != 0)
            & (F.abs(F.col("variance") + F.col("late_arrival_amount")) <= BREAK_TOLERANCE),
            "LATE_ARRIVAL",
        )
        .when(F.col("recorded_net_payment").isNull(), "CALCULATED_BUT_NOT_PAID")
        .when(F.abs(F.col("variance")) > BREAK_TOLERANCE, "BREAK")
        .otherwise("MATCHED"),
    )
    return recon.orderBy(F.abs(F.col("variance")).desc())


# כותב את הדוח ומדפיס כמה פערים צריך לבדוק.
def run(spark: SparkSession, silver_dir: str = PATHS.silver, gold_dir: str = PATHS.gold) -> DataFrame:
    df = transform(spark, silver_dir, gold_dir)
    write_delta(df, table_ref(gold_dir, "reconciliation_report"), mode="overwrite")

    breaks = df.filter("reconciliation_status NOT IN ('MATCHED', 'LATE_ARRIVAL', 'NOT_DUE')").count()
    total = df.count()
    print(f"Reconciliation: {total - breaks:,}/{total:,} periods matched, {breaks:,} breaks flagged for review")
    return df
