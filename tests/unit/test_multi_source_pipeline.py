# מה הקובץ: בדיקות של המקורות המרובים: אירועים, שערים, CDC והתאמה.
# למה הוא כאן: כאן נמצאים רוב מקרי הקצה של אינטגרציה.

"""Multi-source edge cases with Spark: exactly-once file ingestion, malformed and duplicate
events, as-of FX over a weekend, FX provider failover/staleness, CDC out of order with
erasure, cross-system reconciliation and master-data conflicts."""

import json
import urllib.error
from datetime import date, datetime

import pytest
from pyspark.sql import functions as F

from commissions_pipeline.aggregations import agent_master_data, premium_collection_recon
from commissions_pipeline.ingestion import fx_rates
from commissions_pipeline.ingestion.stream_ingest import ingest_jsonl_stream
from commissions_pipeline.transformations import dim_agent_crm, fact_premium_collections as fpc
from commissions_pipeline.transformations.fx_rates_daily import as_of_rates
from commissions_pipeline.transformations.fx_rates_daily import build as build_fx
from commissions_pipeline.utils.tables import read_delta


# אירוע תשלום לבדיקה.
def _event(eid, policy="P1", currency="USD", value="100.00", kind="premium.charged", day="2026-12-14"):
    return json.dumps(
        {
            "event_id": eid,
            "event_type": kind,
            "occurred_at": f"{day}T10:00:00Z",
            "gateway_reference": "gw",
            "payload": {
                "policy_id": policy,
                "customer_id": "c1",
                "billing_period": day[:7],
                "amount": {"value": value, "currency": currency},
                "failure_reason": None,
            },
        }
    )


# כותב קובץ JSON Lines.
def _write(folder, name, lines):
    folder.mkdir(parents=True, exist_ok=True)
    (folder / name).write_text("\n".join(lines) + "\n")


# --- exactly-once file ingestion -----------------------------------------------------------


# כל קובץ נקלט פעם אחת.
def test_stream_ingest_is_exactly_once(spark, tmp_path):
    src, out, cp = tmp_path / "gw", str(tmp_path / "bronze"), str(tmp_path / "cp")
    _write(src / "date=2026-12-14", "a.jsonl", [_event("e1"), _event("e2")])
    assert ingest_jsonl_stream(spark, str(src), out, cp) == 2
    assert ingest_jsonl_stream(spark, str(src), out, cp) == 0  # rerun: nothing new
    _write(src / "date=2026-12-15", "b.jsonl", [_event("e3")])
    assert ingest_jsonl_stream(spark, str(src), out, cp) == 1
    assert read_delta(spark, out).count() == 3


# --- payment events --------------------------------------------------------------------------


# DataFrame של שורות גולמיות.
def _bronze(spark, lines):
    return spark.createDataFrame(
        [(x, f"f{i}.jsonl", datetime(2026, 12, 14, 20, 0, i), "r") for i, x in enumerate(lines)],
        "_raw string, _source_file string, _ingested_at timestamp, _ingest_run_id string",
    )


# שורה שבורה מופרדת ושדה חדש מזוהה.
def test_malformed_lines_are_separated_and_new_fields_detected(spark):
    evolved = json.loads(_event("e2"))
    evolved["risk_score"] = 0.4
    bronze = _bronze(spark, [_event("e1"), json.dumps(evolved), _event("e3")[:40]])
    good, bad = fpc.parse(bronze)
    assert sorted(r.event_id for r in good.collect()) == ["e1", "e2"]
    assert bad.count() == 1
    assert fpc.unexpected_keys(bronze) == ["risk_score"]


# אירוע כפול נשמר פעם אחת.
def test_redelivered_event_is_kept_once(spark):
    good, _ = fpc.parse(_bronze(spark, [_event("e1"), _event("e1"), _event("e2")]))
    assert fpc.dedup(good).count() == 2


# אירוע בסוף שבוע משתמש בשער של יום שישי.
def test_weekend_event_uses_fridays_rate(spark):
    fx = spark.createDataFrame(
        [(date(2026, 12, 11), "EUR", 0.9, "treasury_vendor")],
        "rate_date date, quote_currency string, rate double, provider string",
    )
    facts = spark.createDataFrame(
        [("e1", date(2026, 12, 13), "EUR"), ("e2", date(2026, 12, 13), "USD")],
        "event_id string, event_date date, currency string",
    )
    rows = {r.event_id: r for r in as_of_rates(fx, facts, "event_date", "currency").collect()}
    assert rows["e1"].fx_rate == 0.9 and rows["e1"].fx_age_days == 2
    assert rows["e2"].fx_rate == 1.0 and rows["e2"].fx_provider == "identity"


# הרצה חוזרת בטוחה.
def test_collections_run_is_idempotent_across_redeliveries(spark, tmp_path):
    bronze_dir, silver_dir = str(tmp_path / "b"), str(tmp_path / "s")
    _bronze(spark, [_event("e1"), _event("e2", currency="EUR", value="90.00")]).write.format("delta").save(
        f"{bronze_dir}/payment_events"
    )
    spark.createDataFrame(
        [(date(2026, 12, 14), "EUR", 0.9, "treasury_vendor")],
        "rate_date date, quote_currency string, rate double, provider string",
    ).write.format("delta").save(f"{silver_dir}/fx_rates_daily")
    fpc.run(spark, bronze_dir, silver_dir)
    # the gateway re-sends e1 the next day
    _bronze(spark, [_event("e1")]).withColumn("_ingested_at", F.lit(datetime(2026, 12, 15, 20, 0))).write.format(
        "delta"
    ).mode("append").save(f"{bronze_dir}/payment_events")
    fpc.run(spark, bronze_dir, silver_dir)
    out = {r.event_id: r for r in read_delta(spark, f"{silver_dir}/fact_premium_collections").collect()}
    assert set(out) == {"e1", "e2"}
    assert out["e2"].amount_usd == 100.0


# --- FX provider failover ----------------------------------------------------------------


# שגיאה זמנית: מנסים שוב.
def test_retries_transient_errors_then_succeeds():
    calls, sleeps = [], []

    def flaky():
        calls.append(1)
        if len(calls) < 3:
            raise urllib.error.URLError("timeout")
        return {"ok": True}

    assert fx_rates.with_retries(flaky, sleep=sleeps.append) == {"ok": True}
    assert len(calls) == 3 and len(sleeps) == 2


# שגיאה קבועה: לא מנסים שוב.
def test_permanent_error_is_not_retried():
    calls = []

    def bad():
        calls.append(1)
        raise fx_rates.PermanentError("HTTP 400")

    with pytest.raises(fx_rates.PermanentError):
        fx_rates.with_retries(bad, sleep=lambda s: None)
    assert len(calls) == 1


# קובץ שערים של הספק.
def _vendor(landing, day, rates):
    folder = landing / f"fx_vendor/date={day}"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"rates_{day}.json").write_text(
        json.dumps({"provider": "v", "as_of": day, "base": "USD", "rates": rates})
    )
    (folder / "_SUCCESS").write_text("")


RATES = {"EUR": 0.9, "GBP": 0.8, "ILS": 3.3}


# גיבוי כשה-API נופל, וכשל כשהשער ישן.
def test_fx_falls_back_when_api_is_down_and_fails_when_stale(spark, tmp_path):
    landing, bronze = tmp_path / "landing", str(tmp_path / "bronze")
    _vendor(landing, "2026-12-11", RATES)

    def api_down(url):
        raise urllib.error.URLError("blocked")

    # Saturday: no vendor file, API down -> Friday's rate is fine
    res = fx_rates.run(spark, str(landing), bronze, date(2026, 12, 12), 5, True, api_down, lambda s: None)
    assert res["age_days_EUR"] == 1
    # rerun: the vendor file is not ingested twice
    fx_rates.run(spark, str(landing), bronze, date(2026, 12, 12), 5, True, api_down, lambda s: None)
    assert read_delta(spark, f"{bronze}/fx_rates").count() == 3
    # ten days later with nothing new: refuse to convert with stale rates
    with pytest.raises(RuntimeError, match="older than 5 days"):
        fx_rates.run(spark, str(landing), bronze, date(2026, 12, 21), 5, True, api_down, lambda s: None)


# שער הספק מנצח והפער נמדד.
def test_vendor_rate_wins_and_divergence_is_measured(spark):
    bronze = spark.createDataFrame(
        [
            (date(2026, 12, 14), "EUR", 0.90, "treasury_vendor", datetime(2026, 12, 14)),
            (date(2026, 12, 14), "EUR", 0.95, "ecb_api", datetime(2026, 12, 14)),
            (date(2026, 12, 15), "EUR", 0.91, "ecb_api", datetime(2026, 12, 15)),
        ],
        "rate_date date, quote_currency string, rate double, provider string, _ingested_at timestamp",
    )
    rows = {r.rate_date: r for r in build_fx(bronze).collect()}
    assert rows[date(2026, 12, 14)].rate == 0.90
    assert rows[date(2026, 12, 14)].provider_divergence > 0.05
    assert rows[date(2026, 12, 15)].provider == "ecb_api"


# --- CRM CDC -> SCD2 ---------------------------------------------------------------------


# אירוע CDC לבדיקה.
def _cdc(op, lsn, agent="A1", status="Active", email="a@x.com"):
    img = {"agent_id": agent, "email": email, "phone": "1", "agent_status": status, "agency_id": "G1"}
    return json.dumps(
        {
            "op": op,
            "ts_ms": 1_797_000_000_000 + lsn * 1000,
            "source": {"lsn": lsn},
            "before": img if op in ("u", "d") else None,
            "after": None if op == "d" else img,
        }
    )


# סדר מעורבב, כפילויות ומחיקה.
def test_cdc_out_of_order_duplicates_and_erasure(spark):
    lines = [
        _cdc("u", 2, status="Suspended"),  # update arrives before its create
        _cdc("c", 1),
        _cdc("u", 2, status="Suspended"),  # duplicate
        _cdc("c", 1, agent="A2"),
        _cdc("d", 5, agent="A2"),  # erasure request
    ]
    dim = dim_agent_crm.build(dim_agent_crm.parse(_bronze(spark, lines)))
    a1 = sorted(dim.filter("agent_id = 'A1'").collect(), key=lambda r: r.lsn)
    assert [r.agent_status for r in a1] == ["Active", "Suspended"]
    assert [r.is_current for r in a1] == [False, True]
    a2 = dim.filter("agent_id = 'A2'").collect()
    assert all(r.email is None and r.phone is None for r in a2)
    assert [r.is_deleted for r in a2 if r.is_current] == [True]


# --- Gold: cross-system marts ------------------------------------------------------------


F14 = "/landing/payment_gateway/date=2026-12-14/events.jsonl"


# כל הסטטוסים של התאמת הגביה.
def test_premium_reconciliation_statuses(spark):
    policies = spark.createDataFrame(
        [
            ("P1", "A1", "Active", "2026-01-14", 1200.0),  # paid in full
            ("P2", "A1", "Active", "2026-02-14", 1200.0),  # short
            ("P3", "A1", "Active", "2026-03-14", 1200.0),  # nothing arrived
            ("P4", "A1", "Cancelled", "2026-03-14", 1200.0),  # charged anyway
            ("P5", "A1", "Active", "2026-03-01", 1200.0),  # due before the feed started
            ("P6", "A1", "Active", "2026-03-13", 1200.0),  # due the day before: not expected
        ],
        "policy_id string, agent_id string, policy_status string, policy_start_date string, annual_premium double",
    )
    coll = spark.createDataFrame(
        [
            ("P1", "2026-12", "premium.charged", 100.0, "USD", date(2026, 12, 14), F14),
            ("P2", "2026-12", "premium.charged", 60.0, "USD", date(2026, 12, 14), F14),
            ("P4", "2026-12", "premium.charged", 100.0, "USD", date(2026, 12, 14), F14),
            ("PX", "2026-12", "premium.charged", 100.0, "USD", date(2026, 12, 14), F14),
            # a late event from before the feed went live: compared, never NOT_BILLED
            ("P5", "2026-12", "premium.charged", 100.0, "USD", date(2026, 12, 1), F14),
        ],
        "policy_id string, billing_period string, event_type string, net_collected_usd double, "
        "currency string, event_date date, _source_file string",
    )
    out = {r.policy_id: r.recon_status for r in premium_collection_recon.build(policies, coll).collect()}
    assert out == {
        "P1": "MATCHED",
        "P2": "SHORT",
        "P3": "NOT_BILLED",
        "P4": "UNEXPECTED_CHARGE",
        "PX": "ORPHAN_EVENT",
        "P5": "MATCHED",
    }


# כללי ההכרעה והקונפליקטים.
def test_master_data_survivorship_and_conflicts(spark):
    ams = spark.createDataFrame(
        [
            ("A1", "Ann", "Lee", "old@x.com", "Active", "G1", "Gold", "2020-01-01", "NY", True),
            ("A2", "Bob", "Ray", "b@x.com", "Active", "G1", "Silver", "2020-01-01", "NY", True),
        ],
        "agent_id string, first_name string, last_name string, email string, agent_status string, "
        "agency_id string, tier string, hire_date string, license_state string, is_current boolean",
    )
    crm = spark.createDataFrame(
        [
            ("A1", "new@x.com", "555", "Suspended", "G1", False, datetime(2026, 12, 14), True),
            ("A3", "c@x.com", "556", "Active", "G2", False, datetime(2026, 12, 14), True),
        ],
        "agent_id string, email string, phone string, agent_status string, agency_id string, "
        "is_deleted boolean, valid_from timestamp, is_current boolean",
    )
    golden = {r.agent_id: r for r in agent_master_data.build_golden(ams, crm).collect()}
    assert golden["A1"].email == "new@x.com"  # CRM wins contact details
    assert golden["A1"].agent_status == "Active"  # AMS wins status
    conflicts = {(r.agent_id, r.conflict_type) for r in agent_master_data.build_conflicts(ams, crm).collect()}
    assert conflicts == {("A1", "STATUS_MISMATCH"), ("A2", "MISSING_IN_CRM"), ("A3", "MISSING_IN_AMS")}
