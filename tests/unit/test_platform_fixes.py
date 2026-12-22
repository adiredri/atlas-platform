# מה הקובץ: בדיקות לתיקונים שנעשו בפלטפורמה.
# למה הוא כאן: כל באג שתוקן מקבל בדיקה כדי שלא יחזור (regression).

"""Fixes from the architect-level review: full-path file manifest, leaderboard rank without a
single-partition window, and right to erasure in Bronze (ADR 0040)."""

import json
import os

from pyspark.sql import functions as F
from pyspark.sql.window import Window

from commissions_pipeline.aggregations.agent_leaderboard import global_rank
from commissions_pipeline.governance.erasure import erase_from_bronze
from commissions_pipeline.ingestion.bronze_ingest import ingest_incremental_table
from commissions_pipeline.transformations import dim_agent_crm
from commissions_pipeline.utils.tables import read_delta


# מנחית קובץ לבדיקה.
def _land(folder, name, line):
    os.makedirs(folder, exist_ok=True)
    with open(f"{folder}/{name}", "w") as fh:
        fh.write(f"payment_id\n{line}\n")
    open(f"{folder}/_SUCCESS", "w").close()  # daily drops are read only once complete


# אותו שם קובץ בשתי תיקיות נטען פעמיים.
def test_same_file_name_in_two_folders_is_loaded_twice(spark, tmp_path):
    raw, bronze = f"{tmp_path}/raw", f"{tmp_path}/bronze"
    _land(f"{raw}/payments/ingest_date=2026-01-01", "payments.csv", "P1")
    assert ingest_incremental_table(spark, raw, "payments", bronze) == 1
    _land(f"{raw}/payments/ingest_date=2026-01-02", "payments.csv", "P2")
    ingest_incremental_table(spark, raw, "payments", bronze)
    assert ingest_incremental_table(spark, raw, "payments", bronze) == 0
    loaded = read_delta(spark, f"{bronze}/payments")
    assert sorted(r["payment_id"] for r in loaded.collect()) == ["P1", "P2"]
    log = read_delta(spark, f"{bronze}/_ingest_log")
    assert [r["row_count"] for r in log.collect()] == [1, 1]


# הדירוג זהה לדירוג רגיל, כולל תיקו.
def test_global_rank_matches_a_plain_window_including_ties(spark):
    values = [float(v % 17) for v in range(200)] + [-5.0, 1000.0, 1000.0]
    df = spark.createDataFrame([(i, v) for i, v in enumerate(values)], "id int, net double")
    plain = df.withColumn("rank", F.rank().over(Window.orderBy(F.col("net").desc())))
    ours = global_rank(df, "net", slices=5)
    assert sorted(ours.collect()) == sorted(plain.collect())


# שורת CDC לבדיקה.
def _line(op, agent, lsn):
    img = {
        "agent_id": agent,
        "email": f'{agent}"x@example.com',
        "phone": "+1-555-000-0001",
        "agent_status": "Active",
        "agency_id": "G1",
        "new_field": "kept",
    }
    before, after = (img, None) if op == "d" else (None, img)
    return json.dumps(
        {"op": op, "ts_ms": lsn, "source": {"lsn": lsn}, "before": before, "after": after}, separators=(",", ":")
    )


# המחיקה נוגעת רק בסוכן שביקש.
def test_erasure_redacts_bronze_lines_of_the_erased_agent_only(spark, tmp_path):
    bronze, silver = f"{tmp_path}/bronze", f"{tmp_path}/silver"
    lines = [_line("c", "AGT1", 1), _line("d", "AGT1", 2), _line("c", "AGT10", 3)]
    spark.createDataFrame([(x,) for x in lines], "_raw string").withColumn(
        "_ingested_at", F.current_timestamp()
    ).write.format("delta").save(f"{bronze}/crm_agent_cdc")

    dim_agent_crm.run(spark, bronze, silver)

    raws = [r["_raw"] for r in read_delta(spark, f"{bronze}/crm_agent_cdc").collect()]
    rows = [json.loads(x) for x in raws]  # still valid JSON
    images = [r["before"] or r["after"] for r in rows]
    erased = [i for i in images if i["agent_id"] == "AGT1"]
    other = [i for i in images if i["agent_id"] == "AGT10"]
    assert len(erased) == 2 and all(i["email"] is None and i["phone"] is None for i in erased)
    assert all(i["new_field"] == "kept" for i in erased)
    assert other[0]["email"] == 'AGT10"x@example.com'
    assert erase_from_bronze(spark, f"{bronze}/crm_agent_cdc", ["AGT1"]) == 0  # idempotent
    # a second run over the redacted Bronze gives the same Silver
    again = dim_agent_crm.run(spark, bronze, silver)
    assert again.filter("is_erased AND email IS NOT NULL").count() == 0
    assert again.count() == 3
