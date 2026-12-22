# מה הקובץ: ממד הסוכנים, כולל היסטוריית הדרגות (SCD2).
# למה הוא כאן: דרגה של סוכן משתנה, ועמלה צריכה להיות מחושבת לפי הדרגה שהייתה אז.
# מה נכנס: bronze agents ו-agent_tier_history.
# מה יוצא: silver dim_agent, שורה לכל סוכן ולכל תקופת דרגה.

"""Silver dim_agent: a Type-2 SCD combining agent master data with tier history.

One row per agent per tier period. `is_current = true` identifies the row to
join against for "who is this agent today"; historical rows let Gold compute
commission accurately as-of the transaction date, since an agent's tier (and
therefore commission rate) can change mid-history.
"""

from __future__ import annotations

from pyspark.sql import DataFrame, SparkSession
from pyspark.sql import functions as F
from pyspark.sql.window import Window

from commissions_pipeline.config import PATHS
from commissions_pipeline.contracts.contract import conform, load_contract
from commissions_pipeline.dq.expectations import Check, not_null, run_checks, unique
from commissions_pipeline.utils.delta_helpers import write_delta
from commissions_pipeline.utils.tables import read_delta, table_ref


# ניקוי: טיפוסים, אותיות גדולות במדינת הרישיון, והסרת כפילויות לפי מזהה.
def _clean_agents(bronze_agents: DataFrame) -> DataFrame:
    df = conform(bronze_agents, load_contract("agents"))
    df = df.withColumn("license_state", F.upper(F.trim(F.col("license_state"))))
    # bronze intentionally contains a couple of exact-duplicate re-extract rows: dedupe on the
    # business key here, in Silver, where cleaning rules belong.
    df = df.dropDuplicates(["agent_id"])
    df = df.filter(F.col("agent_id").isNotNull())
    return df


# קורא את שתי הטבלאות ומפעיל את הלוגיקה.
def transform(spark: SparkSession, bronze_dir: str = PATHS.bronze) -> DataFrame:
    agents = read_delta(spark, table_ref(bronze_dir, "agents"))
    tier_history = read_delta(spark, table_ref(bronze_dir, "agent_tier_history"))
    return build(agents, tier_history)


# לוגיקה טהורה על DataFrame, משותפת ל-job ול-pipeline ההצהרתי.
def build(agents: DataFrame, tier_history: DataFrame) -> DataFrame:
    """Pure DataFrame logic, shared by the job and the declarative pipeline."""
    agents_clean = _clean_agents(agents)
    tiers = conform(tier_history, load_contract("agent_tier_history"))

    dim = agents_clean.join(
        tiers.select("agent_id", "tier", "effective_start_date", "effective_end_date", "is_current"),
        on="agent_id",
        how="inner",
    )

    # agent_sk הוא surrogate key (מפתח מלאכותי): מזהה נפרד לכל תקופה של אותו סוכן.
    w = Window.partitionBy("agent_id").orderBy(F.col("effective_start_date").asc())
    dim = dim.withColumn("agent_sk", F.concat_ws("_", F.col("agent_id"), F.row_number().over(w).cast("string")))
    return dim


# בדיקות, ובהן: בדיוק שורה אחת נוכחית לכל סוכן. הטבלה מחולקת (partition) לפי is_current.
def run(spark: SparkSession, bronze_dir: str = PATHS.bronze, silver_dir: str = PATHS.silver) -> DataFrame:
    dim = transform(spark, bronze_dir)

    checks = [
        Check("agent_id_not_null", "agent_id must never be null", not_null("agent_id")),
        Check("agent_sk_unique", "one row per agent per tier period", unique("agent_sk")),
        Check(
            "one_current_row_per_agent",
            "exactly one is_current=true row per agent",
            lambda df: df.filter("is_current = true").groupBy("agent_id").count().filter("count > 1"),
        ),
    ]
    run_checks(spark, dim, checks, table_name="dim_agent", dq_log_path=table_ref(silver_dir, "_dq_log"))

    write_delta(dim, table_ref(silver_dir, "dim_agent"), mode="overwrite", partition_by=["is_current"])
    return dim
