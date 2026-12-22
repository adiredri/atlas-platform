# מה הקובץ: רשומת זהב (golden record) לכל סוכן משתי מערכות, ותור קונפליקטים.
# למה הוא כאן: מערכת הסוכנות וה-CRM לא תמיד מסכימות, וצריך כללי הכרעה לכל שדה.
# זה MDM (Master Data Management, ניהול נתוני אב).
# מה נכנס: silver dim_agent ו-dim_agent_crm.
# מה יוצא: gold agent_golden_record ו-agent_master_conflicts.

"""Gold agent master data: one golden record per agent from two systems, plus a conflict queue.

Two systems describe the same agent: the Agency Management System (AMS: licensing, tier,
employment status; full daily snapshot) and the Agent CRM (contact details and a working
status; CDC feed). They will disagree. Master data management (MDM) answers that with
explicit **survivorship rules**, decided per attribute, not per system:

  attribute                    system of record   why
  ---------------------------  -----------------  -----------------------------------------
  name, license, tier, hire    AMS                regulated data, owned by compliance
  agent_status                 AMS                payroll must follow the employment record
  email, phone                 CRM                agents update contact details in the CRM
  agency_id                    AMS                commission splits are booked by AMS agency

``agent_golden_record`` applies those rules. ``agent_master_conflicts`` lists every
disagreement for a data steward to fix at the source, because a golden record that
silently papers over conflicts just hides the problem.
"""

from __future__ import annotations

from pyspark.sql import DataFrame, SparkSession
from pyspark.sql import functions as F

from commissions_pipeline.config import PATHS
from commissions_pipeline.utils.delta_helpers import table_exists, write_delta
from commissions_pipeline.utils.tables import read_delta, table_ref


# הגרסה הנוכחית במערכת הסוכנות (AMS).
def _current_ams(dim_agent: DataFrame) -> DataFrame:
    return dim_agent.filter("is_current").select(
        "agent_id",
        "first_name",
        "last_name",
        F.col("email").alias("ams_email"),
        F.col("agent_status").alias("ams_status"),
        F.col("agency_id").alias("ams_agency_id"),
        "tier",
        "hire_date",
        "license_state",
    )


# הגרסה הנוכחית ב-CRM.
def _current_crm(dim_agent_crm: DataFrame) -> DataFrame:
    return dim_agent_crm.filter("is_current").select(
        "agent_id",
        F.col("email").alias("crm_email"),
        F.col("phone").alias("crm_phone"),
        F.col("agent_status").alias("crm_status"),
        F.col("agency_id").alias("crm_agency_id"),
        F.col("is_deleted").alias("crm_deleted"),
        F.col("valid_from").alias("crm_updated_at"),
    )


# כאן מיושמים כללי ההכרעה: מייל וטלפון מה-CRM, סטטוס וסוכנות מה-AMS.
def build_golden(dim_agent: DataFrame, dim_agent_crm: DataFrame) -> DataFrame:
    ams, crm = _current_ams(dim_agent), _current_crm(dim_agent_crm)
    live_crm = ~F.coalesce(F.col("crm_deleted"), F.lit(False))
    return ams.join(crm, "agent_id", "left").select(
        "agent_id",
        "first_name",
        "last_name",
        F.when(live_crm, F.coalesce("crm_email", "ams_email")).alias("email"),
        F.when(live_crm, F.col("crm_phone")).alias("phone"),
        F.col("ams_status").alias("agent_status"),
        F.col("ams_agency_id").alias("agency_id"),
        "tier",
        "hire_date",
        "license_state",
        F.when(F.col("crm_status").isNull(), "AMS only")
        .when(live_crm, "AMS + CRM")
        .otherwise("AMS (erased in CRM)")
        .alias("sources"),
        "crm_updated_at",
    )


# כל אי-התאמה נרשמת, כדי שמישהו יתקן במקור ולא נסתיר את הבעיה.
def build_conflicts(dim_agent: DataFrame, dim_agent_crm: DataFrame) -> DataFrame:
    ams, crm = _current_ams(dim_agent), _current_crm(dim_agent_crm)
    j = ams.join(crm, "agent_id", "full_outer")
    in_ams, in_crm = F.col("ams_status").isNotNull(), F.col("crm_status").isNotNull()
    deleted = F.coalesce(F.col("crm_deleted"), F.lit(False))
    # כל כלל: שם, תנאי, הסבר והעמודות להצגה.
    rules = [
        ("MISSING_IN_CRM", in_ams & ~in_crm, "AMS agent has no CRM record", "ams_status", "crm_status"),
        (
            "MISSING_IN_AMS",
            ~in_ams & in_crm & ~deleted,
            "CRM agent unknown to AMS (new hire not yet licensed?)",
            "ams_status",
            "crm_status",
        ),
        (
            "ERASED_IN_CRM",
            in_ams & deleted & (F.col("ams_status") != "Terminated"),
            "CRM erased an agent AMS still employs",
            "ams_status",
            "crm_status",
        ),
        (
            "STATUS_MISMATCH",
            in_ams & in_crm & ~deleted & (F.col("ams_status") != F.col("crm_status")),
            "status differs; AMS wins for payroll",
            "ams_status",
            "crm_status",
        ),
        (
            "AGENCY_MISMATCH",
            in_ams & in_crm & ~deleted & (F.col("ams_agency_id") != F.col("crm_agency_id")),
            "agency differs; AMS wins for commission splits",
            "ams_agency_id",
            "crm_agency_id",
        ),
    ]
    parts = [
        j.filter(cond).select(
            "agent_id",
            F.lit(kind).alias("conflict_type"),
            F.lit(note).alias("resolution"),
            F.col(ams_col).cast("string").alias("ams_value"),
            F.col(crm_col).cast("string").alias("crm_value"),
            "crm_updated_at",
        )
        for kind, cond, note, ams_col, crm_col in rules
    ]
    out = parts[0]
    for p in parts[1:]:
        out = out.unionByName(p)
    return out


# אם עוד לא הגיעו נתוני CRM, מדלגים.
def run(spark: SparkSession, silver_dir: str = PATHS.silver, gold_dir: str = PATHS.gold) -> None:
    crm_ref = table_ref(silver_dir, "dim_agent_crm")
    if not table_exists(spark, crm_ref):
        print("agent master data: no CRM data yet, skipping")
        return
    ams = read_delta(spark, table_ref(silver_dir, "dim_agent"))
    crm = read_delta(spark, crm_ref)
    write_delta(build_golden(ams, crm), table_ref(gold_dir, "agent_golden_record"), mode="overwrite")
    write_delta(build_conflicts(ams, crm), table_ref(gold_dir, "agent_master_conflicts"), mode="overwrite")
