# מה הקובץ: טעינת אירועי תשלום ושינויי CRM (קובצי JSON Lines) לשכבת Bronze.
# למה הוא כאן: צריך לקלוט כל קובץ חדש פעם אחת בדיוק (exactly-once), גם אם הגיע באיחור.
# מה נכנס: תיקיות המשלוח של שער התשלומים ושל ה-CRM.
# מה יוצא: טבלאות Bronze עם השורה הגולמית ב-_raw, בלי פענוח. הפענוח נעשה ב-Silver.
# מושגים: Auto Loader מגלה קבצים חדשים ב-Databricks, ו-checkpoint (נקודת ביקורת) זוכר מה עובד.

"""Bronze for event and CDC feeds: incremental file ingestion with Auto Loader.

The payments gateway and the agent CRM deliver JSON Lines files into date folders. Each
run must pick up exactly the files that arrived since the last run, whatever their
folder date (late files, re-delivered backlogs), and never ingest a file twice.

That is what **Auto Loader** (``format("cloudFiles")``) does on Databricks: it discovers new
files, and records each processed file in the stream's **checkpoint**, so it's exactly-once
without a hand-written manifest (compare ``bronze_ingest.py``, which keeps one for the CSV
feeds; ADR 0006). With ``trigger(availableNow=True)`` the stream processes everything that's
new and then stops, so a scheduled batch job gets streaming's bookkeeping at batch cost.

Lines are landed as raw text (``_raw``), unparsed, with lineage columns. Parsing happens in
Silver against the data contract (ADR 0007): a malformed line or a new field can then never
fail ingestion, and Bronze stays a byte-faithful, replayable copy of what was sent.

Locally (pytest, Docker) Auto Loader doesn't exist, so the same code uses Spark's built-in
file stream source, which has the same checkpoint semantics on a small scale.
"""

from __future__ import annotations

import argparse
import os

from pyspark.sql import SparkSession
from pyspark.sql import functions as F

from commissions_pipeline.dq.expectations import RUN_ID
from commissions_pipeline.sources.layout import CRM_CDC, PAYMENT_GATEWAY, checkpoint_dir, stream_root
from commissions_pipeline.utils.delta_helpers import table_exists
from commissions_pipeline.utils.spark_session import get_spark
from commissions_pipeline.utils.tables import is_uc_table, read_delta, table_ref

# source -> Bronze table name (= the source's data contract name)
# שם המקור מול שם הטבלה ב-Bronze.
STREAM_SOURCES = {PAYMENT_GATEWAY.name: "payment_events", CRM_CDC.name: "crm_agent_cdc"}


def _on_databricks() -> bool:
    return "DATABRICKS_RUNTIME_VERSION" in os.environ


# קולט את כל השורות שעוד לא נראו ומחזיר כמה נוספו.
def ingest_jsonl_stream(spark: SparkSession, source_dir: str, target_ref: str, checkpoint: str) -> int:
    """Append every not-yet-seen ``*.jsonl`` line under `source_dir` to `target_ref`.

    Returns the number of rows this run added. Re-running with no new files adds 0.
    """
    # Rows added = count after - count before (a Delta count is answered from metadata).
    # סופרים לפני ואחרי כדי לדעת כמה נוסף.
    before = read_delta(spark, target_ref).count() if table_exists(spark, target_ref) else 0
    # ב-Databricks משתמשים ב-Auto Loader. מקומית משתמשים במקור הקבצים הרגיל של Spark.
    if _on_databricks():
        reader = (
            spark.readStream.format("cloudFiles")
            .option("cloudFiles.format", "text")
            # schema location is required by Auto Loader; for text it only stores `value`
            .option("cloudFiles.schemaLocation", f"{checkpoint}/_schema")
            # a re-delivered file with the same name is NOT ingested again (default false)
            .option("cloudFiles.allowOverwrites", "false")
            .option("pathGlobFilter", "*.jsonl")
        )
    else:
        reader = (
            spark.readStream.format("text")
            .option("recursiveFileLookup", "true")
            .option("pathGlobFilter", "*.jsonl")
            .option("maxFilesPerTrigger", 1000)
        )

    # כל שורה נשמרת כטקסט, יחד עם שם הקובץ וזמן הקליטה. שורות ריקות מסוננות.
    stream = (
        reader.load(source_dir)
        .filter(F.length(F.trim("value")) > 0)
        .select(
            F.col("value").alias("_raw"),
            F.col("_metadata.file_path").alias("_source_file"),
            F.current_timestamp().alias("_ingested_at"),
            F.lit(RUN_ID).alias("_ingest_run_id"),
        )
    )
    # availableNow: מעבד את כל מה שחדש ואז עוצר. כך עבודת batch מקבלת את הניהול של streaming.
    writer = (
        stream.writeStream.format("delta")
        .outputMode("append")
        .option("checkpointLocation", checkpoint)
        .trigger(availableNow=True)
    )
    query = writer.toTable(target_ref) if is_uc_table(target_ref) else writer.start(target_ref)
    query.awaitTermination()

    if not table_exists(spark, target_ref):
        return 0
    return read_delta(spark, target_ref).count() - before


# מריץ את שני המקורות. מקור שעוד לא שלח כלום מדולג.
def run(spark: SparkSession, landing_dir: str, out_dir: str, sources: list[str] | None = None) -> dict[str, int]:
    from commissions_pipeline.sources.layout import SOURCES

    by_name = {s.name: s for s in SOURCES}
    counts = {}
    for name in sources or list(STREAM_SOURCES):
        table = STREAM_SOURCES[name]
        root = stream_root(landing_dir, by_name[name])
        if not os.path.isdir(root):
            print(f"{name}: nothing delivered yet under {root}")
            counts[table] = 0
            continue
        counts[table] = ingest_jsonl_stream(spark, root, table_ref(out_dir, table), checkpoint_dir(landing_dir, table))
    return counts


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--landing-dir", required=True, help="landing volume root")
    parser.add_argument("--out-dir", required=True, help="Bronze location (path or UC schema)")
    parser.add_argument("--source", action="append", choices=sorted(STREAM_SOURCES), help="default: all")
    args = parser.parse_args(argv)

    spark = get_spark("stream-ingest")
    for table, n in run(spark, args.landing_dir, args.out_dir, args.source).items():
        print(f"{table:>24s}: {n:>8,} new rows -> {table_ref(args.out_dir, table)}")


if __name__ == "__main__":
    main()
