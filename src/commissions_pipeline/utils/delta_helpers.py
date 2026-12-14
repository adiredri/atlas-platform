"""Reusable Delta Lake patterns: idempotent writes, upserts, and SCD2 merges.

Every function takes a table *reference* that is either a Delta path or a Unity
Catalog ``catalog.schema.table`` name (see ``utils/tables.py``).
"""

from __future__ import annotations

from delta.tables import DeltaTable
from pyspark.sql import DataFrame, SparkSession
from pyspark.sql import functions as F

from commissions_pipeline.utils.tables import is_uc_table


def table_exists(spark: SparkSession, ref: str) -> bool:
    if is_uc_table(ref):
        return spark.catalog.tableExists(ref)
    try:
        DeltaTable.forPath(spark, ref)
        return True
    except Exception:
        return False


def delta_table(spark: SparkSession, ref: str) -> DeltaTable:
    if not is_uc_table(ref):
        return DeltaTable.forPath(spark, ref)
    # Open-source Delta 3.1 can't parse 3-part names for the built-in `spark_catalog`
    # (used to emulate Unity Catalog in local tests); Databricks handles them natively.
    if ref.startswith("spark_catalog."):
        ref = ref.removeprefix("spark_catalog.")
    return DeltaTable.forName(spark, ref)


def write_delta(
    df: DataFrame,
    ref: str,
    mode: str = "overwrite",
    partition_by: list[str] | None = None,
    merge_schema: bool = False,
) -> None:
    writer = df.write.format("delta").mode(mode)
    if mode == "overwrite":
        writer = writer.option("overwriteSchema", "true")
    if merge_schema:
        writer = writer.option("mergeSchema", "true")
    if partition_by:
        writer = writer.partitionBy(*partition_by)
    if is_uc_table(ref):
        writer.saveAsTable(ref)
    else:
        writer.save(ref)


def upsert_delta(
    spark: SparkSession,
    df: DataFrame,
    ref: str,
    key_cols: list[str],
    partition_by: list[str] | None = None,
    newer_col: str | None = None,
) -> None:
    """Merge-by-key upsert: idempotent, re-running with the same input changes nothing.

    With `newer_col`, a matched row is only overwritten when the incoming version is at
    least as new, so replaying an old batch can never roll a record back in time.
    """
    if not table_exists(spark, ref):
        write_delta(df, ref, mode="overwrite", partition_by=partition_by)
        return

    condition = " AND ".join(f"target.{c} <=> source.{c}" for c in key_cols)
    update_if = f"source.{newer_col} >= target.{newer_col}" if newer_col else None
    (
        delta_table(spark, ref)
        .alias("target")
        .merge(df.alias("source"), condition)
        .whenMatchedUpdateAll(condition=update_if)
        .whenNotMatchedInsertAll()
        .execute()
    )


def insert_new_keys(
    spark: SparkSession,
    df: DataFrame,
    ref: str,
    key_cols: list[str],
    partition_by: list[str] | None = None,
) -> None:
    """Insert-only merge: rows whose key already exists are ignored.

    The right write for immutable events delivered at-least-once: a redelivered event
    (same id) is a no-op, and the first recorded version is never rewritten.
    """
    if not table_exists(spark, ref):
        write_delta(df, ref, mode="overwrite", partition_by=partition_by)
        return
    condition = " AND ".join(f"target.{c} <=> source.{c}" for c in key_cols)
    (
        delta_table(spark, ref)
        .alias("target")
        .merge(df.alias("source"), condition)
        .whenNotMatchedInsertAll()
        .execute()
    )


def scd2_merge(
    spark: SparkSession,
    updates: DataFrame,
    ref: str,
    key_col: str,
    tracked_cols: list[str],
    effective_start_col: str = "effective_start_date",
    effective_end_col: str = "effective_end_date",
    is_current_col: str = "is_current",
) -> None:
    """Type-2 slowly changing dimension merge.

    `updates` must contain one row per key representing its *current* state
    plus `effective_start_col`. Rows whose tracked columns changed get their
    old version closed out (effective_end + is_current=false) and a new
    current version inserted, so the dimension can be queried as-of any date.
    """

    def _as_current(df: DataFrame) -> DataFrame:
        return df.withColumn(is_current_col, F.lit(True)).withColumn(
            effective_end_col, F.lit(None).cast("date")
        )

    if not table_exists(spark, ref):
        write_delta(_as_current(updates), ref, mode="overwrite")
        return

    target = delta_table(spark, ref)
    # null-safe comparison: a change from NULL to a value is still a change
    change_condition = " OR ".join(f"NOT (target.{c} <=> source.{c})" for c in tracked_cols)

    current = target.toDF().filter(f"{is_current_col} = true")
    joined = current.alias("target").join(updates.alias("source"), key_col, "inner")
    changed_keys = [
        r[key_col] for r in joined.filter(change_condition).select(key_col).distinct().collect()
    ]

    if changed_keys:
        target.update(
            condition=F.col(key_col).isin(changed_keys) & F.col(is_current_col),
            set={is_current_col: F.lit(False), effective_end_col: F.current_date()},
        )
        new_versions = _as_current(updates.filter(F.col(key_col).isin(changed_keys)))
        write_delta(new_versions, ref, mode="append")

    existing_keys = [r[key_col] for r in current.select(key_col).distinct().collect()]
    brand_new = _as_current(updates.filter(~F.col(key_col).isin(existing_keys)))
    if brand_new.take(1):
        write_delta(brand_new, ref, mode="append")
