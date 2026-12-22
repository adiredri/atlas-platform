# מה הקובץ: בדיקות מקרי קצה של הטעינה האינקרמנטלית.
# למה הוא כאן: אלה המקרים ששוברים pipelines אמיתיים.

"""Phase 2 edge cases: idempotency, schema drift, column-order drift, corrections,
late-arriving data and full-refresh backfills, on small hand-written landing files."""

import csv
import os

import pytest

from commissions_pipeline.aggregations import late_adjustments
from commissions_pipeline.dq.expectations import DataQualityError
from commissions_pipeline.ingestion.bronze_ingest import ingest_incremental_table
from commissions_pipeline.transformations import fact_commission_transactions as fct
from commissions_pipeline.utils.tables import read_delta

COLS = [
    "transaction_id",
    "policy_id",
    "agent_id",
    "product_id",
    "transaction_type",
    "transaction_date",
    "premium_amount",
    "commission_rate",
    "commission_amount",
]


# שורת עסקה לבדיקה.
def _txn(i, date="2025-06-10", amount="10.0", agent="AGT1"):
    return {
        "transaction_id": f"T{i}",
        "policy_id": f"P{i}",
        "agent_id": agent,
        "product_id": "AUTO",
        "transaction_type": "New Business",
        "transaction_date": date,
        "premium_amount": "100.0",
        "commission_rate": "0.1",
        "commission_amount": amount,
    }


# מנחית קובץ CSV כמו מערכת מקור.
def land(raw, month, rows, name=None, columns=COLS):
    folder = f"{raw}/commission_transactions/ingest_month={month}"
    os.makedirs(folder, exist_ok=True)
    path = f"{folder}/{name or f'commission_transactions_{month}.csv'}"
    with open(path, "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=columns, extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)
    return path


# מכין lakehouse זמני.
@pytest.fixture
def lake(tmp_path):
    raw, bronze, silver = (f"{tmp_path}/{d}" for d in ("raw", "bronze", "silver"))

    def cycle(full_refresh=False):
        new = ingest_incremental_table(spark_holder["s"], raw, "commission_transactions", bronze)
        fct.run(spark_holder["s"], bronze, silver, full_refresh=full_refresh)
        return new

    spark_holder = {}
    return raw, bronze, silver, cycle, spark_holder


# קורא את התוצאה ב-Silver.
def _silver(spark, silver):
    return {r["transaction_id"]: r for r in read_delta(spark, f"{silver}/fact_commission_transactions").collect()}


# הרצה חוזרת לא משנה.
def test_rerun_is_a_noop(spark, lake):
    raw, bronze, silver, cycle, h = lake
    h["s"] = spark
    land(raw, "2025-06", [_txn(i) for i in range(5)])
    assert cycle() == 5
    assert cycle() == 0  # manifest: the same file is never ingested twice
    assert read_delta(spark, f"{bronze}/commission_transactions").count() == 5
    assert len(_silver(spark, silver)) == 5


# ב-Bronze הכול טקסט.
def test_bronze_lands_everything_as_strings(spark, lake):
    raw, bronze, _, cycle, h = lake
    h["s"] = spark
    land(raw, "2025-06", [_txn(1)])
    cycle()
    types = dict(read_delta(spark, f"{bronze}/commission_transactions").dtypes)
    assert types["commission_amount"] == "string"


# קובץ מתוקן מעדכן בלי כפילות.
def test_corrected_file_updates_silver_without_duplicates(spark, lake):
    raw, _, silver, cycle, h = lake
    h["s"] = spark
    land(raw, "2025-06", [_txn(1, amount="10.0"), _txn(2)])
    cycle()
    # the source re-sends T1 with a corrected amount in a new file
    land(raw, "2025-06", [_txn(1, amount="12.5")], name="commission_transactions_2025-06_fix.csv")
    cycle()
    rows = _silver(spark, silver)
    assert len(rows) == 2
    assert rows["T1"]["commission_amount"] == 12.5


# סדר עמודות שונה לא מבלבל.
def test_reordered_columns_land_in_the_right_place(spark, lake):
    raw, _, silver, cycle, h = lake
    h["s"] = spark
    land(raw, "2025-06", [_txn(1)])
    land(raw, "2025-07", [_txn(2, date="2025-07-01", amount="33.0")], columns=list(reversed(COLS)))
    cycle()
    rows = _silver(spark, silver)
    assert rows["T2"]["commission_amount"] == 33.0
    assert rows["T2"]["agent_id"] == "AGT1"


# עמודה חדשה נשמרת ומדווחת.
def test_new_source_column_is_kept_in_bronze_and_logged_as_drift(spark, lake):
    raw, bronze, silver, cycle, h = lake
    h["s"] = spark
    land(raw, "2025-06", [_txn(1)])
    cycle()
    row = {**_txn(2, date="2025-07-01"), "sales_channel": "online"}
    land(raw, "2025-07", [row], columns=COLS + ["sales_channel"])
    cycle()

    b = read_delta(spark, f"{bronze}/commission_transactions")
    assert "sales_channel" in b.columns
    assert b.filter("transaction_id = 'T1'").first()["sales_channel"] is None
    drift = read_delta(spark, f"{silver}/_dq_log").filter(
        "check_name = 'schema_no_unexpected_columns' AND passed = false"
    )
    assert "sales_channel" in drift.first()["description"]
    assert len(_silver(spark, silver)) == 2  # a warning, not a stop


# עמודת חובה חסרה עוצרת.
def test_missing_required_column_stops_the_run(spark, lake):
    raw, _, _, cycle, h = lake
    h["s"] = spark
    land(raw, "2025-06", [_txn(1)], columns=[c for c in COLS if c != "agent_id"])
    with pytest.raises(DataQualityError, match="agent_id"):
        cycle()


# איחור מסומן לתיקון.
def test_late_arrival_is_flagged_for_adjustment(spark, lake, tmp_path):
    raw, _, silver, cycle, h = lake
    h["s"] = spark
    land(raw, "2025-06", [_txn(1, date="2025-06-10")])
    # a June transaction that only lands in the August file
    land(raw, "2025-08", [_txn(2, date="2025-06-20", amount="40.0")])
    cycle()
    late = late_adjustments.transform(spark, silver).collect()
    assert [r["transaction_id"] for r in late] == ["T2"]
    assert late[0]["original_pay_period"] == "2025-06"
    assert late[0]["months_late"] == 2
    assert late[0]["adjustment_amount"] == 40.0


# בנייה מחדש נותנת אותה תוצאה.
def test_full_refresh_rebuilds_the_same_result(spark, lake):
    raw, _, silver, cycle, h = lake
    h["s"] = spark
    land(raw, "2025-06", [_txn(i) for i in range(3)])
    cycle()
    land(raw, "2025-07", [_txn(1, amount="99.0")], name="fix.csv")
    cycle()
    incremental = {k: v["commission_amount"] for k, v in _silver(spark, silver).items()}
    fct.run(spark, f"{os.path.dirname(raw)}/bronze", silver, full_refresh=True)
    rebuilt = {k: v["commission_amount"] for k, v in _silver(spark, silver).items()}
    assert incremental == rebuilt == {"T0": 10.0, "T1": 99.0, "T2": 10.0}
