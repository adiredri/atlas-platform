"""Silver fact_commission_transactions: cleaned, typed, quality-checked commission events.

New Business, Renewal, and Override transactions should always carry a
positive commission_amount — a negative value here is a fat-fingered sign
error at the source, not a business chargeback (those live in their own
fact table). Rows that fail that check are quarantined rather than silently
corrected, since flipping a sign on financial data without confirmation
would be the wrong call for a real payments pipeline.

Note on where the checks run: the sign check runs on the *pre-split* data.
Running it on the clean half would be a tautology (we just filtered out the
non-positive rows, so it could never fail). Instead it measures how many rows
were quarantined and fails the pipeline only if that share exceeds
MAX_QUARANTINE_RATIO: a trickle of bad source rows is normal, a spike means
something upstream broke and a human should look before agents get paid.
"""

from __future__ import annotations

from pyspark.sql import DataFrame, SparkSession
from pyspark.sql import functions as F

from commissions_pipeline.config import PATHS
from commissions_pipeline.dq.expectations import (
    Check,
    in_set,
    not_null,
    run_checks,
    unique,
)
from commissions_pipeline.utils.delta_helpers import write_delta
from commissions_pipeline.utils.tables import read_delta, table_ref

VALID_TYPES = {"New Business", "Renewal", "Override"}
MAX_QUARANTINE_RATIO = (
    0.02  # source error rate is ~0.2-0.5%; 2% leaves headroom for small-batch noise
)


def _is_quarantined(col: str = "commission_amount"):
    return (F.col(col) <= 0) | F.col(col).isNull()


def transform(spark: SparkSession, bronze_dir: str = PATHS.bronze) -> tuple[DataFrame, DataFrame]:
    df = read_delta(spark, table_ref(bronze_dir, "commission_transactions"))
    df = df.withColumn("transaction_date", F.to_date("transaction_date")).drop(
        "_ingested_at", "_source_file"
    )
    df = df.withColumn("pay_period", F.date_format("transaction_date", "yyyy-MM"))

    clean = df.filter(~_is_quarantined())
    quarantined = df.filter(_is_quarantined())
    return clean, quarantined


def run(
    spark: SparkSession, bronze_dir: str = PATHS.bronze, silver_dir: str = PATHS.silver
) -> DataFrame:
    clean, quarantined = transform(spark, bronze_dir)
    dq_log_path = table_ref(silver_dir, "_dq_log")

    # 1) Quarantine-rate check on ALL incoming rows (clean + quarantined), see module docstring.
    run_checks(
        spark,
        clean.unionByName(quarantined),
        [
            Check(
                "commission_amount_positive",
                f"commission_amount must be positive (quarantined; fails above "
                f"{MAX_QUARANTINE_RATIO:.0%} of rows)",
                lambda d: d.filter(_is_quarantined()),
                max_failure_ratio=MAX_QUARANTINE_RATIO,
            )
        ],
        table_name="fact_commission_transactions",
        dq_log_path=dq_log_path,
    )

    # 2) Zero-tolerance structural checks on the rows we are about to publish.
    checks = [
        Check(
            "transaction_id_not_null",
            "transaction_id must never be null",
            not_null("transaction_id"),
        ),
        Check("transaction_id_unique", "transaction_id must be unique", unique("transaction_id")),
        Check("agent_id_not_null", "agent_id must never be null", not_null("agent_id")),
        Check(
            "transaction_type_valid",
            "transaction_type must be one of the known enum values",
            in_set("transaction_type", VALID_TYPES),
        ),
    ]
    run_checks(
        spark,
        clean,
        checks,
        table_name="fact_commission_transactions",
        dq_log_path=dq_log_path,
    )

    write_delta(
        clean,
        table_ref(silver_dir, "fact_commission_transactions"),
        mode="overwrite",
        partition_by=["pay_period"],
    )
    if quarantined.take(1):
        write_delta(
            quarantined,
            table_ref(silver_dir, "_quarantine/fact_commission_transactions"),
            mode="overwrite",
        )
    return clean
