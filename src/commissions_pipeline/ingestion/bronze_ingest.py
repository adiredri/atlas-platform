# מה הקובץ: טעינת קובצי CSV לשכבת Bronze, בלי לשנות אותם, בתוספת עמודות lineage.
# למה הוא כאן: Bronze הוא עותק נאמן של המקור. אם מתגלה באג ב-Silver, בונים מחדש מ-Bronze.
# מה נכנס: קבצים בתיקיית raw: צילומים מלאים (טבלאות ייחוס) וקבצים אינקרמנטליים (תנועות).
# מה יוצא: טבלאות Delta ב-Bronze וטבלת _ingest_log, שזוכרת אילו קבצים כבר נטענו.

"""Bronze layer: land raw CSV extracts into Delta, unchanged, with lineage columns.

Bronze is intentionally "dumb": every column is landed as STRING, exactly as the source
sent it, plus lineage columns (`_ingested_at`, `_source_file`, `_ingest_run_id`). Typing
and cleaning happen in Silver, against the data contract. That makes Bronze a faithful,
replayable copy: if a Silver bug is found next month, Silver is rebuilt from Bronze
without re-pulling from source systems.

Two load patterns, matching how the sources actually deliver data:

* Reference tables (agents, agencies, ...) arrive as **full snapshots**. Only the latest
  `full_load_date=` snapshot is kept, and the Bronze table is overwritten.
* Transactional tables (policies, commission_transactions, chargebacks, payments) arrive
  as **incremental files**. Each run ingests only files it hasn't seen before, tracked in
  the `_ingest_log` table (file manifest) by their **full path**, so two files with the
  same name in different folders are both loaded. Re-running is a no-op: the load is idempotent.

Edge cases handled here, because they are cheapest to handle at the door:

* **Schema drift**: a new file with an extra column is appended with `mergeSchema`, so the
  column appears in Bronze (older rows get NULL). Silver decides what to do with it.
* **Column order drift**: Spark's CSV reader maps columns *by position* when several files
  are read together, so a file with reordered columns would silently shift values into the
  wrong columns. Files are therefore grouped by header and combined with `unionByName`.
* **Re-landed files**: a file already in the manifest is skipped. A *corrected* file under a
  new name is ingested; Silver resolves the duplicate keys (latest ingested wins).

On Databricks at scale, Auto Loader (`cloudFiles`) does the file tracking, schema
inference/evolution and rescued-data capture for you; see ADR 0006 for why this project
implements the manifest explicitly.
"""

from __future__ import annotations

import argparse
import os
from collections import defaultdict
from datetime import UTC, datetime
from urllib.parse import unquote, urlparse

from pyspark.sql import DataFrame, SparkSession
from pyspark.sql import functions as F

from commissions_pipeline.config import PATHS
from commissions_pipeline.dq.expectations import RUN_ID
from commissions_pipeline.sources.layout import SUCCESS_MARKER
from commissions_pipeline.utils.delta_helpers import delta_table, table_exists, write_delta
from commissions_pipeline.utils.spark_session import get_spark
from commissions_pipeline.utils.tables import read_delta, table_ref

# שתי דרכי טעינה: טבלאות ייחוס נדרסות בכל פעם, ותנועות רק מתווספות.
REFERENCE_TABLES = ["agencies", "agents", "agent_tier_history", "products", "commission_plans"]
INCREMENTAL_TABLES = ["policies", "commission_transactions", "chargebacks", "payments"]
INGEST_LOG = "_ingest_log"


# קורא הכול כטקסט. קבצים מקובצים לפי שורת הכותרת, כי Spark ממפה עמודות לפי מיקום,
# וקובץ שסדר העמודות בו שונה היה מזיז ערכים לעמודה הלא נכונה.
def _read_csv_as_strings(spark: SparkSession, files: list[str]) -> DataFrame:
    """Read CSV files with every column as STRING, safely across differing headers."""
    by_header: dict[str, list[str]] = defaultdict(list)
    for f in files:
        with open(f, encoding="utf-8") as fh:
            by_header[fh.readline().strip()].append(f)

    frames = [
        spark.read.option("header", True).option("inferSchema", False).csv(group)
        # `_metadata.file_path` is the file-source metadata column (Spark 3.3+); it replaces
        # `input_file_name()`, which Unity Catalog / serverless compute doesn't support.
        .withColumn("_source_file", F.col("_metadata.file_path"))
        for group in by_header.values()
    ]
    df = frames[0]
    for other in frames[1:]:
        # מאחדים לפי שם עמודה. עמודה שחסרה בקבוצה אחת מקבלת NULL.
        df = df.unionByName(other, allowMissingColumns=True)
    return df


# תיקיית משלוח יומית נקראת רק כשיש בה הקובץ _SUCCESS, אחרת אולי המשלוח עוד באמצע.
def _list_csv_files(root: str) -> list[str]:
    """CSV files under `root`, skipping daily deliveries that aren't complete yet.

    A daily drop (``ingest_date=`` folder) is only complete once the source wrote its
    ``_SUCCESS`` marker; reading before that could ingest half a delivery (ADR 0012).
    """
    found = []
    for dirpath, _, filenames in os.walk(root):
        if "ingest_date=" in os.path.basename(dirpath) and SUCCESS_MARKER not in filenames:
            continue
        found += [os.path.join(dirpath, n) for n in filenames if n.endswith(".csv")]
    return sorted(found)


# אותו קובץ יכול להופיע בכמה צורות כתיבה. כאן מביאים את כולן לצורה אחת.
def _path_key(path: str) -> str:
    """One spelling per file: Spark reports `file:/a/b` or `dbfs:/a/b`, `os.walk` says `/a/b`."""
    if ":/" in path:
        path = unquote(urlparse(path).path)
    return os.path.abspath(path)


# אילו קבצים כבר נטענו לטבלה הזאת.
def _already_ingested(spark: SparkSession, out_dir: str, name: str) -> set[str]:
    log_ref = table_ref(out_dir, INGEST_LOG)
    if not table_exists(spark, log_ref):
        return set()
    rows = read_delta(spark, log_ref).filter(F.col("table_name") == name).select("file_path")
    return {_path_key(r["file_path"]) for r in rows.collect()}


# רושם ביומן את הקבצים שנטענו, וכמה שורות הגיעו מכל אחד.
def _record_ingested(
    spark: SparkSession, out_dir: str, name: str, files: list[str], df: DataFrame, reprocess: bool = False
) -> None:
    counts = {_path_key(r["_source_file"]): r["count"] for r in df.groupBy("_source_file").count().collect()}
    now = datetime.now(UTC).isoformat()
    rows = [(name, os.path.basename(f), f, counts.get(_path_key(f), 0), now, RUN_ID) for f in files]
    log_ref = table_ref(out_dir, INGEST_LOG)
    # בטעינה מחדש (backfill) מוחקים את הרישום הישן של הטבלה.
    if reprocess and table_exists(spark, log_ref):
        delta_table(spark, log_ref).delete(F.col("table_name") == name)
    log = spark.createDataFrame(
        rows, "table_name string, file_name string, file_path string, row_count long, ingested_at string, run_id string"
    )
    write_delta(log, log_ref, mode="append")


# מוסיף לכל שורה מתי נטענה ובאיזו ריצה.
def _with_lineage(df: DataFrame) -> DataFrame:
    return df.withColumn("_ingested_at", F.current_timestamp()).withColumn("_ingest_run_id", F.lit(RUN_ID))


# לוקח רק את הצילום האחרון (לפי תאריך בשם התיקייה) ודורס את הטבלה.
def ingest_reference_table(spark: SparkSession, raw_dir: str, name: str, out_dir: str) -> int:
    """Full snapshot: keep only the latest `full_load_date=` partition, overwrite Bronze."""
    root = f"{raw_dir}/reference/{name}"
    snapshots = sorted(d for d in os.listdir(root) if d.startswith("full_load_date="))
    if not snapshots:
        raise FileNotFoundError(f"no full_load_date= snapshot under {root}")
    files = _list_csv_files(f"{root}/{snapshots[-1]}")
    df = _with_lineage(_read_csv_as_strings(spark, files))
    write_delta(df, table_ref(out_dir, name), mode="overwrite")
    return df.count()


# טוען רק קבצים חדשים, ומחזיר כמה שורות נוספו.
def ingest_incremental_table(
    spark: SparkSession, raw_dir: str, name: str, out_dir: str, reprocess: bool = False
) -> int:
    """Append only files not yet in the manifest. Returns the number of new rows."""
    files = _list_csv_files(f"{raw_dir}/{name}")
    if not reprocess:
        seen = _already_ingested(spark, out_dir, name)
        files = [f for f in files if _path_key(f) not in seen]
    if not files:
        return 0

    df = _with_lineage(_read_csv_as_strings(spark, files))
    mode = "overwrite" if reprocess else "append"
    ref = table_ref(out_dir, name)
    # mergeSchema: a new source column is added to the table instead of failing the load
    # schema drift: עמודה חדשה מהמקור נוספת לטבלה ולא מפילה את הטעינה.
    write_delta(df, ref, mode=mode, merge_schema=True)
    # Count what actually landed, from the table, rather than caching the input:
    # DataFrame.cache()/persist() is not supported on serverless compute, and recounting
    # the CSVs would read every file a second time. RUN_ID is unique per process and
    # max_concurrent_runs=1, so this filter is exactly this load's rows.
    # סופרים את מה שבאמת נכתב, מתוך הטבלה, כי cache לא נתמך ב-serverless.
    written = read_delta(spark, ref).filter(F.col("_ingest_run_id") == RUN_ID)
    _record_ingested(spark, out_dir, name, files, written, reprocess)
    return written.count()


# מריץ את כל הטבלאות.
def run(
    spark: SparkSession, raw_dir: str = PATHS.raw, out_dir: str | None = None, reprocess: bool = False
) -> dict[str, int]:
    out_dir = out_dir or PATHS.bronze
    counts: dict[str, int] = {}
    for name in REFERENCE_TABLES:
        counts[name] = ingest_reference_table(spark, raw_dir, name, out_dir)
    for name in INCREMENTAL_TABLES:
        counts[name] = ingest_incremental_table(spark, raw_dir, name, out_dir, reprocess)
    return counts


# נקודת הכניסה משורת הפקודה, וגם מה שמשימת Databricks מפעילה.
def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw-dir", default=PATHS.raw, help="directory of raw CSV landing files")
    parser.add_argument("--out-dir", default=PATHS.bronze, help="Bronze location (path or UC schema)")
    parser.add_argument(
        "--reprocess",
        action="store_true",
        help="ignore the file manifest and rebuild Bronze from every landed file (backfill)",
    )
    args = parser.parse_args(argv)

    spark = get_spark("bronze-ingest")
    counts = run(spark, args.raw_dir, args.out_dir, args.reprocess)
    for name, n in counts.items():
        print(f"{name:>24s}: {n:>8,} new rows -> {table_ref(args.out_dir, name)}")


if __name__ == "__main__":
    main()
