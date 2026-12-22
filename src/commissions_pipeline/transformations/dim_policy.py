# מה הקובץ: ממד הפוליסות, שורה נוכחית אחת לכל פוליסה.
# למה הוא כאן: פוליסה נשלחת שוב כשהיא משתנה, והגרסה האחרונה מנצחת (SCD1, בלי היסטוריה).
# מה נכנס: bronze policies.
# מה יוצא: silver dim_policy, ושורות בעייתיות ל-quarantine (הסגר).
# quarantine: שורה בלי פרמיה נשמרת בצד ולא נמחקת, כדי שאפשר לבדוק אותה.

"""Silver dim_policy: one current row per policy (incremental, latest version wins).

A policy is re-sent by the source when it changes (e.g. Active -> Cancelled), so the same
policy_id can arrive several times; the most recently ingested version wins (SCD1).
Policies with a null premium can't support a commission calculation, so they are
quarantined: written out separately rather than silently dropped, so they stay auditable.
"""

from __future__ import annotations

from pyspark.sql import DataFrame, SparkSession
from pyspark.sql import functions as F

from commissions_pipeline.config import PATHS
from commissions_pipeline.contracts.contract import load_contract
from commissions_pipeline.dq.expectations import Check, not_null, positive, run_checks, unique
from commissions_pipeline.transformations._incremental import conform_and_dedup, merge_into_silver, read_new_bronze
from commissions_pipeline.utils.tables import table_ref

# עד 2 אחוזים בהסגר זה רעש רגיל. יותר מזה עוצר את הריצה.
MAX_QUARANTINE_RATIO = 0.02  # source error rate is ~0.2-0.5%; 2% leaves headroom for small-batch noise
# ...but a handful of bad rows in a small daily batch is not a spike (see Check.max_failing_rows)
MAX_QUARANTINE_ROWS = 3
TABLE = "dim_policy"


# מחזיר שני DataFrame: תקינים ובהסגר.
def transform(
    spark: SparkSession, bronze_dir: str = PATHS.bronze, silver_dir: str | None = None, full_refresh: bool = False
) -> tuple[DataFrame, DataFrame]:
    target = table_ref(silver_dir, TABLE) if silver_dir else None
    bronze = read_new_bronze(spark, bronze_dir, "policies", target, full_refresh)
    dq_log = table_ref(silver_dir, "_dq_log") if silver_dir else None
    df = conform_and_dedup(spark, bronze, load_contract("policies"), TABLE, dq_log)
    return df.filter(F.col("annual_premium").isNotNull()), df.filter(F.col("annual_premium").isNull())


def run(
    spark: SparkSession, bronze_dir: str = PATHS.bronze, silver_dir: str = PATHS.silver, full_refresh: bool = False
) -> DataFrame:
    clean, quarantined = transform(spark, bronze_dir, silver_dir, full_refresh)
    dq_log_path = table_ref(silver_dir, "_dq_log")

    # הבדיקה נמדדת על כל השורות, אחרת היא לא הייתה יכולה להיכשל לעולם.
    # Measured on all deduped rows: checking "premium not null" on the clean half alone could
    # never fail, because the nulls were just filtered out of it.
    run_checks(
        spark,
        clean.unionByName(quarantined),
        [
            Check(
                "premium_not_null",
                f"annual_premium must be present (quarantined; fails above {MAX_QUARANTINE_RATIO:.0%} of rows)",
                not_null("annual_premium"),
                max_failure_ratio=MAX_QUARANTINE_RATIO,
                max_failing_rows=MAX_QUARANTINE_ROWS,
            )
        ],
        table_name=TABLE,
        dq_log_path=dq_log_path,
    )

    checks = [
        Check("policy_id_not_null", "policy_id must never be null", not_null("policy_id")),
        Check("policy_id_unique", "one row per policy after dedup", unique("policy_id")),
        Check("premium_positive", "annual_premium must be positive", positive("annual_premium")),
    ]
    run_checks(spark, clean, checks, table_name=TABLE, dq_log_path=dq_log_path)

    # מיזוג ל-Silver, ושורות ההסגר לטבלה נפרדת.
    contract = load_contract("policies")
    merge_into_silver(spark, clean, table_ref(silver_dir, TABLE), contract, full_refresh, ["policy_status"])
    if quarantined.take(1):
        merge_into_silver(spark, quarantined, table_ref(silver_dir, f"_quarantine/{TABLE}"), contract, full_refresh)
    return clean
