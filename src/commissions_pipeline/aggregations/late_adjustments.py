# מה הקובץ: עמלות שהגיעו אחרי שתקופת השכר שלהן כבר שולמה.
# למה הוא כאן: לא מוחקים ולא משכתבים היסטוריה. הסכום הופך לתיקון בתקופה הפתוחה הבאה.
# מה נכנס: silver fact_commission_transactions.
# מה יוצא: gold late_adjustments.

"""Gold late_adjustments: commission that landed after its pay period was already paid.

Late-arriving data is the classic edge case in financial pipelines. A commission
transaction dated in June that the source only sends in August was *not* in June's
payment run (finance pays a few days after month end on what had arrived). We must
neither drop it nor silently restate June, because June's payment is history. Instead it
becomes an adjustment owed in the next open pay period.

This mart lists those rows with the period they belong to, the month they landed in,
and the amount still owed, and Gold reconciliation uses it to explain breaks.
"""

from __future__ import annotations

from pyspark.sql import DataFrame, SparkSession
from pyspark.sql import functions as F

from commissions_pipeline.config import PATHS
from commissions_pipeline.utils.delta_helpers import write_delta
from commissions_pipeline.utils.tables import read_delta, table_ref


def transform(spark: SparkSession, silver_dir: str = PATHS.silver) -> DataFrame:
    txns = read_delta(spark, table_ref(silver_dir, "fact_commission_transactions"))
    # מאוחר הוא מי שחודש ההגעה שלו אחרי תקופת השכר שלו.
    late = txns.filter((F.col("landed_month") != "") & (F.col("landed_month") > F.col("pay_period")))
    return late.select(
        "transaction_id",
        "agent_id",
        "policy_id",
        "transaction_type",
        "transaction_date",
        F.col("pay_period").alias("original_pay_period"),
        "landed_month",
        F.months_between(
            F.to_date(F.concat("landed_month", F.lit("-01"))), F.to_date(F.concat("pay_period", F.lit("-01")))
        )
        .cast("int")
        .alias("months_late"),
        F.col("commission_amount").alias("adjustment_amount"),
        # paid as an adjustment in the payment run of the month it landed in
        F.col("landed_month").alias("adjust_in_pay_period"),
    )


def run(spark: SparkSession, silver_dir: str = PATHS.silver, gold_dir: str = PATHS.gold) -> DataFrame:
    df = transform(spark, silver_dir)
    write_delta(df, table_ref(gold_dir, "late_adjustments"), mode="overwrite")
    return df
