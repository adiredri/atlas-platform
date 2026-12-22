# מה הקובץ: היסטוריית SCD2 של פרטי קשר וסטטוס של סוכנים, מתוך ה-CDC של ה-CRM.
# למה הוא כאן: השינויים מגיעים בלי סדר ובכפילויות, וצריך לבנות מהם היסטוריה נכונה.
# מה נכנס: bronze crm_agent_cdc.
# מה יוצא: silver dim_agent_crm.
# tombstone (מצבה): מחיקה הופכת לגרסה אחרונה מסומנת, וההיסטוריה נשארת.
# זכות למחיקה (GDPR): המייל והטלפון נמחקים מכל הגרסאות, גם מ-Bronze (ADR 0040).

"""Silver dim_agent_crm: SCD Type 2 history of agent contact/status data, built from CDC.

The CRM sends a change feed (Debezium-style): ``op`` = r (initial snapshot), c (create),
u (update), d (delete), each with a log sequence number (``lsn``) that totally orders the
changes, and the row image before/after the change.

Edge cases and how they're handled:

* **Out of order delivery** (an update arriving before its create, or a backlog file after
  a newer one): versions are ordered by ``lsn``, never by arrival time.
* **Duplicate events** (the connector re-sent one): deduplicated on (agent_id, lsn).
* **Deletes**: a delete becomes a final tombstone version (``is_deleted``) so history
  queries still work, and it closes the previous version.
* **Right to erasure**: a CRM delete here is a GDPR-style erasure request, so the agent's
  email and phone are nulled in *every* version, not only the latest. (A plain SCD2 would
  keep the PII forever in history; that's a compliance bug, not a feature.) The raw CDC
  lines in Bronze are redacted too, and old file versions are vacuumed (ADR 0040).

Build strategy: a full rebuild from Bronze each run. The feed is small (thousands of
events), and a rebuild is trivially correct under out-of-order arrival. At large scale
you'd switch to an incremental ``MERGE`` or, in Lakeflow Declarative Pipelines,
``create_auto_cdc_flow(..., sequence_by="lsn", stored_as_scd_type=2)``, which implements
exactly these rules for you (ADR 0012).
"""

from __future__ import annotations

from pyspark.sql import DataFrame, SparkSession
from pyspark.sql import functions as F
from pyspark.sql.window import Window

from commissions_pipeline.dq.expectations import Check, in_set, not_null, run_checks
from commissions_pipeline.governance.erasure import erase_from_bronze, purge_history
from commissions_pipeline.utils.delta_helpers import table_exists, write_delta
from commissions_pipeline.utils.tables import read_delta, table_ref

TABLE = "dim_agent_crm"
SOURCE = "crm_agent_cdc"
# מבנה שורת הסוכן, ומבנה הודעת ה-CDC שמפוענחת מה-JSON.
IMAGE = "agent_id string, email string, phone string, agent_status string, agency_id string"
CDC_SCHEMA = (
    f"op string, ts_ms long, source struct<lsn: long>, "
    f"before struct<{IMAGE.replace(' string', ': string')}>, "
    f"after struct<{IMAGE.replace(' string', ': string')}>"
)
# r צילום ראשוני, c יצירה, u עדכון, d מחיקה.
OPS = {"r", "c", "u", "d"}


# שורה אחת לכל אירוע שינוי. במחיקה לוקחים את המצב שלפני.
def parse(bronze: DataFrame) -> DataFrame:
    """One row per change event in contract shape (row image = after, or before for d)."""
    e = bronze.withColumn("e", F.from_json("_raw", CDC_SCHEMA)).filter(F.col("e.op").isNotNull())
    img = F.when(F.col("e.op") == "d", F.col("e.before")).otherwise(F.col("e.after"))
    return e.select(
        F.col("e.op").alias("op"),
        F.col("e.source.lsn").alias("lsn"),
        F.col("e.ts_ms").alias("ts_ms"),
        img.agent_id.alias("agent_id"),
        img.email.alias("email"),
        img.phone.alias("phone"),
        img.agent_status.alias("agent_status"),
        img.agency_id.alias("agency_id"),
        "_ingested_at",
    )


# בונה את כל ההיסטוריה מחדש. פשוט ונכון גם כשהסדר מעורבב.
def build(events: DataFrame) -> DataFrame:
    # אירוע שנשלח פעמיים מזוהה לפי סוכן ו-lsn.
    dedup = Window.partitionBy("agent_id", "lsn").orderBy(F.col("_ingested_at").asc())
    events = events.withColumn("_rn", F.row_number().over(dedup)).filter("_rn = 1").drop("_rn")

    # הסדר נקבע לפי lsn ולא לפי זמן ההגעה.
    by_lsn = Window.partitionBy("agent_id").orderBy("lsn")
    erased = events.groupBy("agent_id").agg(F.max(F.col("op") == "d").alias("_erased"))
    # valid_to של גרסה הוא ה-valid_from של הבאה אחריה (lead). לגרסה האחרונה אין סוף.
    versions = (
        events.join(erased, "agent_id")
        .withColumn("valid_from", F.timestamp_millis("ts_ms"))
        .withColumn("valid_to", F.lead("valid_from").over(by_lsn))
        .withColumn("is_current", F.col("valid_to").isNull())
        .withColumn("is_deleted", F.col("op") == "d")
        .withColumn("version", F.row_number().over(by_lsn))
    )
    # אם הסוכן ביקש מחיקה, מאפסים את המידע האישי בכל הגרסאות.
    for pii in ("email", "phone"):
        versions = versions.withColumn(pii, F.when(F.col("_erased"), F.lit(None).cast("string")).otherwise(F.col(pii)))
    # agent_crm_sk: מפתח לכל גרסה.
    return versions.select(
        F.concat_ws("_", "agent_id", F.col("version").cast("string")).alias("agent_crm_sk"),
        "agent_id",
        "email",
        "phone",
        "agent_status",
        "agency_id",
        "op",
        "lsn",
        "valid_from",
        "valid_to",
        "is_current",
        "is_deleted",
        F.col("_erased").alias("is_erased"),
        F.col("_ingested_at").alias("_bronze_ingested_at"),
    )


# בדיקות איכות, כתיבה, ורק אחר כך מחיקת המידע הגולמי והגרסאות הישנות של הקבצים.
def run(spark: SparkSession, bronze_dir: str, silver_dir: str) -> DataFrame | None:
    src = table_ref(bronze_dir, SOURCE)
    if not table_exists(spark, src):
        print(f"{SOURCE}: no Bronze table yet, skipping")
        return None
    events = parse(read_delta(spark, src))
    dim = build(events)
    run_checks(
        spark,
        dim,
        [
            Check("agent_id_not_null", "every change names an agent", not_null("agent_id")),
            Check("op_valid", "op is one of r, c, u, d", in_set("op", OPS)),
            Check(
                "one_current_version",
                "exactly one current version per agent",
                lambda d: d.filter("is_current").groupBy("agent_id").count().filter("count > 1"),
            ),
            Check(
                "erased_pii_gone",
                "no email or phone survives for an erased agent",
                lambda d: d.filter(F.col("is_erased") & (F.col("email").isNotNull() | F.col("phone").isNotNull())),
            ),
        ],
        table_name=TABLE,
        dq_log_path=table_ref(silver_dir, "_dq_log"),
    )
    target = table_ref(silver_dir, TABLE)
    write_delta(dim, target, mode="overwrite")

    # הסדר חשוב: קודם Silver נכתב בבטחה, ואז מוחקים.
    # Right to erasure, after Silver is safely written: the raw copy and the old versions.
    erased = [r["agent_id"] for r in events.filter("op = 'd'").select("agent_id").distinct().collect()]
    if erased:
        redacted = erase_from_bronze(spark, src, erased)
        purge_history(spark, target)
        print(f"{SOURCE}: {len(erased)} erased agents, {redacted} raw Bronze lines redacted")
    return dim
