# מה הקובץ: המכניקה המשותפת לכל טבלאות ה-Silver.
# למה הוא כאן: כל טבלת עובדות עוברת אותם שלבים, ולכן כותבים אותם פעם אחת.
# מה נכנס: שורות Bronze חדשות וחוזה הנתונים.
# מה יוצא: טבלה מעודכנת ב-Silver.
# השלבים: watermark (סימן מים, עד איפה כבר עיבדנו), בדיקת drift, המרת טיפוסים, הסרת כפילויות ומיזוג.

"""Shared Silver mechanics: contract conformance, watermarking, dedup, idempotent merge.

Each Silver fact follows the same steps:

1. **Watermark**: read only Bronze rows ingested after the newest row already in Silver
   (`_bronze_ingested_at`). `--full-refresh` ignores the watermark (backfill/rebuild).
2. **Schema drift**: compare the batch's columns to the data contract. Missing required
   columns stop the run; unexpected new columns are logged as a warning.
3. **Conform**: cast Bronze strings to contract types.
4. **Dedup**: one row per primary key, the most recently ingested version wins
   (ties broken by source file name, so a later monthly file beats an earlier one).
5. **Merge** into Silver by primary key, only overwriting with newer versions.

Steps 1 + 5 make every run idempotent: re-running with no new Bronze data is a no-op,
and replaying old data can never roll a record back.
"""

from __future__ import annotations

from pyspark.sql import DataFrame, SparkSession
from pyspark.sql import functions as F
from pyspark.sql.window import Window

from commissions_pipeline.contracts.contract import Contract, conform, drift_report
from commissions_pipeline.dq.expectations import check_schema_drift
from commissions_pipeline.utils.delta_helpers import table_exists, upsert_delta, write_delta
from commissions_pipeline.utils.tables import read_delta, table_ref

# זמן הקליטה ב-Bronze נשמר גם ב-Silver, ולפיו יודעים מה חדש.
WATERMARK_COL = "_bronze_ingested_at"


# קורא רק שורות שנקלטו אחרי השורה החדשה ביותר ב-Silver. כך לא מעבדים הכול כל יום.
def read_new_bronze(
    spark: SparkSession, bronze_dir: str, source: str, silver_ref: str | None, full_refresh: bool
) -> DataFrame:
    bronze = read_delta(spark, table_ref(bronze_dir, source))
    if full_refresh or silver_ref is None or not table_exists(spark, silver_ref):
        return bronze
    watermark = read_delta(spark, silver_ref).agg(F.max(WATERMARK_COL)).first()[0]
    return bronze if watermark is None else bronze.filter(F.col("_ingested_at") > watermark)


# בודק את המבנה, ממיר טיפוסים ומשאיר שורה אחת לכל מפתח.
def conform_and_dedup(
    spark: SparkSession, bronze: DataFrame, contract: Contract, table_name: str, dq_log_path: str | None
) -> DataFrame:
    drift = drift_report(bronze, contract)
    # רושמים סטייה מהחוזה רק אם יש כזאת.
    if drift.missing_required or drift.unexpected_columns:
        check_schema_drift(
            spark, drift.missing_required, drift.unexpected_columns, table_name, dq_log_path, total_rows=bronze.count()
        )

    for col in ("_ingested_at", "_source_file"):
        if col not in bronze.columns:
            bronze = bronze.withColumn(col, F.lit(None).cast("string"))
    typed = conform(bronze, contract, keep=("_ingested_at", "_source_file")).withColumnRenamed(
        "_ingested_at", WATERMARK_COL
    )

    # Window (חלון): בתוך כל מפתח ממספרים מהחדש לישן ושומרים את הראשון.
    w = Window.partitionBy(*contract.primary_key).orderBy(
        F.col(WATERMARK_COL).desc_nulls_last(), F.col("_source_file").desc_nulls_last()
    )
    return typed.withColumn("_rn", F.row_number().over(w)).filter("_rn = 1").drop("_rn")


# בבנייה מלאה דורסים. אחרת מבצעים upsert, ורק גרסה חדשה יותר מחליפה.
def merge_into_silver(
    spark: SparkSession,
    df: DataFrame,
    ref: str,
    contract: Contract,
    full_refresh: bool,
    partition_by: list[str] | None = None,
) -> None:
    if full_refresh:
        write_delta(df, ref, mode="overwrite", partition_by=partition_by)
    else:
        upsert_delta(spark, df, ref, list(contract.primary_key), partition_by=partition_by, newer_col=WATERMARK_COL)


# החודש שבו המקור שלח את השורה, לפי שם התיקייה. משמש לזיהוי נתונים מאוחרים.
def landed_month(source_file_col: str = "_source_file"):
    """Month the source actually sent the row, from the landing path.

    Historical extracts land in ``ingest_month=YYYY-MM`` folders, daily drops in
    ``ingest_date=YYYY-MM-DD`` folders; both yield ``YYYY-MM``.
    """
    return F.regexp_extract(F.col(source_file_col), r"ingest_(?:month|date)=(\d{4}-\d{2})", 1)
