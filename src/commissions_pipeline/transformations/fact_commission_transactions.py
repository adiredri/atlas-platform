# מה הקובץ: טבלת העובדות של עסקאות העמלה.
# למה הוא כאן: זה הבסיס לחישוב מה מגיע לכל סוכן.
# מה נכנס: bronze commission_transactions.
# מה יוצא: silver fact_commission_transactions, ושורות עם סכום לא חיובי להסגר.
# לא מתקנים סימן של סכום כספי בלי אישור, אלא שמים בצד.
# נתונים מאוחרים: landed_month מאפשר ל-Gold למצוא עסקאות שפספסו את ריצת השכר.

"""Silver fact_commission_transactions: typed, deduplicated, quality-checked commission events.

New Business, Renewal and Override transactions always carry a positive
commission_amount. A non-positive value is a sign error at the source, not a business
chargeback (those live in their own fact table). Such rows are quarantined rather than
silently corrected: flipping a sign on financial data without confirmation is not our call.

The sign check runs on *all* incoming rows (clean + quarantined), because on the clean
half alone it could never fail. It stops the run only if the quarantined share exceeds
MAX_QUARANTINE_RATIO: a trickle of bad rows is normal, a spike means something upstream
broke (ADR 0003).

Late data: `landed_month` records when the row actually arrived. A row that lands after
its pay period (e.g. a June transaction in the August file) was missed by that period's
payment run; Gold `late_adjustments` surfaces these for the next payroll.
"""

from __future__ import annotations

from pyspark.sql import DataFrame, SparkSession
from pyspark.sql import functions as F

from commissions_pipeline.config import PATHS
from commissions_pipeline.contracts.contract import load_contract
from commissions_pipeline.dq.expectations import Check, in_set, not_null, run_checks, unique
from commissions_pipeline.transformations._incremental import (
    conform_and_dedup,
    landed_month,
    merge_into_silver,
    read_new_bronze,
)
from commissions_pipeline.utils.tables import table_ref

# סוגי העסקה המותרים, וסף ההסגר.
VALID_TYPES = {"New Business", "Renewal", "Override"}
MAX_QUARANTINE_RATIO = 0.02  # source error rate is ~0.2-0.5%; 2% leaves headroom for small-batch noise
# ...but a handful of bad rows in a small daily batch is not a spike (see Check.max_failing_rows)
MAX_QUARANTINE_ROWS = 3
TABLE = "fact_commission_transactions"


# התנאי להסגר: סכום ריק או לא חיובי.
def _is_quarantined(col: str = "commission_amount"):
    return (F.col(col) <= 0) | F.col(col).isNull()


# מחזיר שני DataFrame: תקינים ובהסגר.
def transform(
    spark: SparkSession, bronze_dir: str = PATHS.bronze, silver_dir: str | None = None, full_refresh: bool = False
) -> tuple[DataFrame, DataFrame]:
    contract = load_contract("commission_transactions")
    target = table_ref(silver_dir, TABLE) if silver_dir else None
    bronze = read_new_bronze(spark, bronze_dir, "commission_transactions", target, full_refresh)
    dq_log = table_ref(silver_dir, "_dq_log") if silver_dir else None
    df = conform_and_dedup(spark, bronze, contract, TABLE, dq_log)
    df = df.withColumn("pay_period", F.date_format("transaction_date", "yyyy-MM")).withColumn(
        "landed_month", landed_month()
    )
    return df.filter(~_is_quarantined()), df.filter(_is_quarantined())


def run(
    spark: SparkSession, bronze_dir: str = PATHS.bronze, silver_dir: str = PATHS.silver, full_refresh: bool = False
) -> DataFrame:
    clean, quarantined = transform(spark, bronze_dir, silver_dir, full_refresh)
    dq_log_path = table_ref(silver_dir, "_dq_log")

    # בדיקה ראשונה: שיעור ההסגר מתוך כל השורות.
    # 1) Quarantine-rate check on ALL incoming rows (clean + quarantined), see docstring.
    run_checks(
        spark,
        clean.unionByName(quarantined),
        [
            Check(
                "commission_amount_positive",
                f"commission_amount must be positive (quarantined; fails above {MAX_QUARANTINE_RATIO:.0%} of rows)",
                lambda d: d.filter(_is_quarantined()),
                max_failure_ratio=MAX_QUARANTINE_RATIO,
                max_failing_rows=MAX_QUARANTINE_ROWS,
            )
        ],
        table_name=TABLE,
        dq_log_path=dq_log_path,
    )

    # בדיקה שנייה: בדיקות מבנה בלי סובלנות, על מה שעומדים לפרסם.
    # 2) Zero-tolerance structural checks on the rows we are about to publish.
    checks = [
        Check("transaction_id_not_null", "transaction_id must never be null", not_null("transaction_id")),
        Check("transaction_id_unique", "transaction_id must be unique", unique("transaction_id")),
        Check("agent_id_not_null", "agent_id must never be null", not_null("agent_id")),
        Check("transaction_date_valid", "transaction_date must parse as a date", not_null("transaction_date")),
        Check(
            "transaction_type_valid",
            "transaction_type must be one of the known enum values",
            in_set("transaction_type", VALID_TYPES),
        ),
    ]
    run_checks(spark, clean, checks, table_name=TABLE, dq_log_path=dq_log_path)

    # מיזוג ל-Silver, מחולק לפי תקופת שכר.
    contract = load_contract("commission_transactions")
    merge_into_silver(spark, clean, table_ref(silver_dir, TABLE), contract, full_refresh, ["pay_period"])
    if quarantined.take(1):
        merge_into_silver(spark, quarantined, table_ref(silver_dir, f"_quarantine/{TABLE}"), contract, full_refresh)
    return clean
