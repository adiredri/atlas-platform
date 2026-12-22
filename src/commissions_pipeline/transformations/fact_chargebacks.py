# מה הקובץ: טבלת העובדות של chargebacks (החזרי עמלה).
# למה הוא כאן: מקטינה את התשלום לסוכן כשפוליסה בוטלה מוקדם.
# מה נכנס: bronze chargebacks.
# מה יוצא: silver fact_chargebacks.

"""Silver fact_chargebacks: commission clawbacks from early policy cancellations (incremental)."""

from __future__ import annotations

from pyspark.sql import DataFrame, SparkSession
from pyspark.sql import functions as F

from commissions_pipeline.config import PATHS
from commissions_pipeline.contracts.contract import load_contract
from commissions_pipeline.dq.expectations import Check, not_null, run_checks, unique
from commissions_pipeline.transformations._incremental import (
    conform_and_dedup,
    landed_month,
    merge_into_silver,
    read_new_bronze,
)
from commissions_pipeline.utils.tables import table_ref

TABLE = "fact_chargebacks"


# שורות חדשות בלבד, ובנוסף pay_period (תקופת שכר, שנה וחודש) ו-landed_month (מתי הגיע).
def transform(
    spark: SparkSession, bronze_dir: str = PATHS.bronze, silver_dir: str | None = None, full_refresh: bool = False
) -> DataFrame:
    target = table_ref(silver_dir, TABLE) if silver_dir else None
    bronze = read_new_bronze(spark, bronze_dir, "chargebacks", target, full_refresh)
    dq_log = table_ref(silver_dir, "_dq_log") if silver_dir else None
    df = conform_and_dedup(spark, bronze, load_contract("chargebacks"), TABLE, dq_log)
    return df.withColumn("pay_period", F.date_format("chargeback_date", "yyyy-MM")).withColumn(
        "landed_month", landed_month()
    )


# בדיקה ייחודית: סכום chargeback חייב להיות שלילי.
def run(
    spark: SparkSession, bronze_dir: str = PATHS.bronze, silver_dir: str = PATHS.silver, full_refresh: bool = False
) -> DataFrame:
    df = transform(spark, bronze_dir, silver_dir, full_refresh)

    checks = [
        Check("chargeback_id_not_null", "chargeback_id must never be null", not_null("chargeback_id")),
        Check("chargeback_id_unique", "chargeback_id must be unique", unique("chargeback_id")),
        Check(
            "chargeback_amount_negative",
            "a chargeback must reduce commission, so amount must be negative",
            lambda d: d.filter(F.col("chargeback_amount").isNull() | (F.col("chargeback_amount") >= 0)),
        ),
    ]
    run_checks(spark, df, checks, table_name=TABLE, dq_log_path=table_ref(silver_dir, "_dq_log"))

    merge_into_silver(
        spark, df, table_ref(silver_dir, TABLE), load_contract("chargebacks"), full_refresh, ["pay_period"]
    )
    return df
