# מה הקובץ: בדיקות של כתובות טבלאות: נתיב מול Unity Catalog.
# למה הוא כאן: מוודאות שאותו קוד עובד בשני המצבים.

"""Path mode vs. Unity Catalog mode addressing.

Locally, `spark_catalog.<schema>` behaves like a Unity Catalog `catalog.schema`, so the
"table mode" used on Databricks is exercised here without a workspace.
"""

import pytest

from commissions_pipeline.dq import gate
from commissions_pipeline.dq.expectations import Check, not_null, run_checks
from commissions_pipeline.utils.delta_helpers import upsert_delta, write_delta
from commissions_pipeline.utils.tables import is_uc_schema, read_delta, table_ref


@pytest.mark.parametrize(
    "base,name,expected",
    [
        ("data/silver", "dim_agent", "data/silver/dim_agent"),
        ("data/silver", "_dq_log", "data/silver/_dq_log"),
        ("/Volumes/ws/s/landing", "x", "/Volumes/ws/s/landing/x"),
        ("workspace.commissions_silver", "dim_agent", "workspace.commissions_silver.dim_agent"),
        ("workspace.commissions_silver", "_dq_log", "workspace.commissions_silver.dq_log"),
        (
            "workspace.commissions_silver",
            "_quarantine/dim_policy",
            "workspace.commissions_silver.quarantine_dim_policy",
        ),
    ],
)
# הכתובת נבנית נכון.
def test_table_ref(base, name, expected):
    assert table_ref(base, name) == expected


# נתיב עם נקודה לא נחשב לסכמה.
def test_relative_paths_with_dots_are_not_mistaken_for_schemas():
    assert not is_uc_schema("./data")
    assert not is_uc_schema("data/silver.v2")
    assert is_uc_schema("workspace.commissions_gold")


# סכמה זמנית שמדמה קטלוג.
@pytest.fixture
def uc_schema(spark):
    spark.sql("CREATE DATABASE IF NOT EXISTS uc_mode_test")
    yield "spark_catalog.uc_mode_test"
    spark.sql("DROP DATABASE IF EXISTS uc_mode_test CASCADE")


# כתיבה, קריאה ו-upsert בטבלה.
def test_write_read_and_upsert_in_table_mode(spark, uc_schema):
    ref = table_ref(uc_schema, "t")
    write_delta(spark.createDataFrame([(1, "a")], ["id", "v"]), ref)
    upsert_delta(spark, spark.createDataFrame([(1, "b"), (2, "c")], ["id", "v"]), ref, ["id"])
    rows = {r["id"]: r["v"] for r in read_delta(spark, ref).collect()}
    assert rows == {1: "b", 2: "c"}
    assert spark.catalog.tableExists(ref)


# השער עובר ואז נכשל לפי הריצה האחרונה.
def test_dq_gate_passes_then_fails_on_latest_run(spark, uc_schema, monkeypatch):
    log = table_ref(uc_schema, "_dq_log")
    ok = spark.createDataFrame([(1,)], ["id"])
    run_checks(spark, ok, [Check("id", "d", not_null("id"))], "t", dq_log_path=log)
    gate.main(["--silver-dir", uc_schema])  # no exception = pass

    from commissions_pipeline.dq import expectations

    monkeypatch.setattr(expectations, "RUN_ID", "a-later-run")
    bad = spark.createDataFrame([(None,)], "id int")
    run_checks(spark, bad, [Check("id", "d", not_null("id"))], "t", dq_log_path=log, fail_on_error=False)
    with pytest.raises(SystemExit):
        gate.main(["--silver-dir", uc_schema])
