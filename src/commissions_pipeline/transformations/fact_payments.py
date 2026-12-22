# מה הקובץ: טבלת העובדות של תשלומים לסוכנים.
# למה הוא כאן: מאפשרת לבדוק אם ששילמו תואם את מה שחושב.
# מה נכנס: bronze payments.
# מה יוצא: silver fact_payments.

"""Silver fact_payments: agent payment-run records from the finance system (incremental)."""

from __future__ import annotations

from pyspark.sql import DataFrame, SparkSession
from pyspark.sql import functions as F

from commissions_pipeline.config import PATHS, PAYMENT_STATUSES
from commissions_pipeline.contracts.contract import load_contract
from commissions_pipeline.dq.expectations import Check, in_set, not_null, run_checks, unique
from commissions_pipeline.transformations._incremental import conform_and_dedup, merge_into_silver, read_new_bronze
from commissions_pipeline.utils.tables import table_ref

TABLE = "fact_payments"


# שורות חדשות, לאחר בדיקת מבנה והסרת כפילויות.
def transform(
    spark: SparkSession, bronze_dir: str = PATHS.bronze, silver_dir: str | None = None, full_refresh: bool = False
) -> DataFrame:
    target = table_ref(silver_dir, TABLE) if silver_dir else None
    bronze = read_new_bronze(spark, bronze_dir, "payments", target, full_refresh)
    dq_log = table_ref(silver_dir, "_dq_log") if silver_dir else None
    return conform_and_dedup(spark, bronze, load_contract("payments"), TABLE, dq_log)


# בדיקות, ובהן אזהרה (לא עצירה) על תאריך תשלום עתידי.
def run(
    spark: SparkSession, bronze_dir: str = PATHS.bronze, silver_dir: str = PATHS.silver, full_refresh: bool = False
) -> DataFrame:
    df = transform(spark, bronze_dir, silver_dir, full_refresh)

    checks = [
        Check("payment_id_not_null", "payment_id must never be null", not_null("payment_id")),
        Check("payment_id_unique", "payment_id must be unique", unique("payment_id")),
        Check(
            "payment_status_valid",
            "payment_status must be one of the known enum values",
            in_set("payment_status", set(PAYMENT_STATUSES)),
        ),
        Check(
            "payment_date_not_in_future",
            "a payment run that hasn't happened yet should not be in the feed",
            lambda d: d.filter(F.col("payment_date") > F.current_date()),
            severity="warn",
        ),
    ]
    run_checks(spark, df, checks, table_name=TABLE, dq_log_path=table_ref(silver_dir, "_dq_log"))

    merge_into_silver(spark, df, table_ref(silver_dir, TABLE), load_contract("payments"), full_refresh, ["pay_period"])
    return df
