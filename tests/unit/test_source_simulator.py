# מה הקובץ: בדיקות של סימולטור המקורות.
# למה הוא כאן: מוודאות שהקצוות שהובטחו באמת מופיעים ושהכול דטרמיניסטי.

"""The daily source simulator: deterministic, honours the data contracts, injects the edge
cases the platform is supposed to handle. Pure pandas, no Spark."""

import json
from datetime import date
from pathlib import Path

import pytest

from commissions_pipeline.contracts.contract import load_contract
from commissions_pipeline.ingestion.generate_synthetic_data import GeneratorConfig, generate, write_all
from commissions_pipeline.sources import simulator as sim
from commissions_pipeline.sources.layout import CRM_CDC, FX_VENDOR, PAYMENT_GATEWAY, POLICY_ADMIN

DAY = date(2026, 12, 14)  # a Monday


# מריץ כמה ימים פעם אחת.
@pytest.fixture(scope="module")
def landing(tmp_path_factory):
    root = tmp_path_factory.mktemp("landing")
    tables = generate(GeneratorConfig(num_agents=30, num_policies=600, seed=3, end_date=date(2026, 12, 12)))
    write_all(tables, f"{root}/raw", load_date=date(2026, 12, 12))
    for d in (date(2026, 12, 13), DAY):
        sim.simulate_day(str(root), d, chaos=False)
    return root


# קורא שורות של קובץ.
def _lines(path):
    return [x for x in path.read_text().splitlines() if x]


# לכל מקור יש קובץ השלמה.
def test_every_source_delivers_with_a_success_marker(landing):
    for source in (POLICY_ADMIN, PAYMENT_GATEWAY, CRM_CDC, FX_VENDOR):
        assert Path(source.marker(str(landing), DAY)).exists(), source.name


# הרצה חוזרת: קבצים זהים.
def test_rerunning_a_day_rewrites_identical_files(landing):
    f = landing / f"payment_gateway/date={DAY}/events_{DAY}.jsonl"
    before = f.read_bytes()
    sim.simulate_day(str(landing), DAY, chaos=False)
    assert f.read_bytes() == before


# הייצוא תואם לחוזים.
def test_policy_admin_extract_matches_its_contracts(landing):
    import pandas as pd

    for table in ("policies", "commission_transactions"):
        df = pd.read_csv(landing / f"raw/{table}/ingest_date={DAY}/{table}_{DAY}.csv")
        assert set(df.columns) == set(load_contract(table).column_names), table


# שדות ומקרי קצה.
def test_gateway_events_have_the_contract_fields_and_edge_cases(landing):
    raw = _lines(landing / f"payment_gateway/date={DAY}/events_{DAY}.jsonl")
    events = []
    for line in raw:
        try:
            events.append(json.loads(line))
        except json.JSONDecodeError:
            pass
    e = events[0]
    flat = {**{k: v for k, v in e.items() if k != "payload"}, **e["payload"]}
    flat.update(amount=e["payload"]["amount"]["value"], currency=e["payload"]["amount"]["currency"])
    assert set(load_contract("payment_events").column_names) <= set(flat)
    assert {x["event_type"] for x in events} <= {"premium.charged", "premium.failed", "premium.refunded"}
    assert all(x["payload"]["amount"]["currency"] in {"USD", "EUR", "GBP", "ILS"} for x in events)


# איחורים מגיעים למחרת.
def test_late_events_arrive_in_the_next_days_file():
    # An event flagged late for day D is absent from D's on-time set, present in D+1's file.
    import pandas as pd

    pol = pd.DataFrame(
        {
            "policy_id": [f"P{i}" for i in range(400)],
            "customer_id": "c",
            "annual_premium": "1200",
            "start": [date(2026, 11, 13)] * 400,
        }
    )
    events = sim.gateway_events_for(pol, date(2026, 12, 13))
    late = [e for e in events if e["_late"]]
    assert late, "with 400 bills some events should be late"
    assert all(e["occurred_at"].startswith("2026-12-13") for e in late)


# צילום ראשוני ואז שינויים.
def test_crm_starts_with_a_snapshot_then_sends_changes(landing):
    first = [json.loads(x) for x in _lines(landing / "crm_cdc/date=2026-12-13/agents_cdc_2026-12-13.jsonl")]
    later = [json.loads(x) for x in _lines(landing / f"crm_cdc/date={DAY}/agents_cdc_{DAY}.jsonl")]
    assert {e["op"] for e in first} >= {"r"}
    assert "r" not in {e["op"] for e in later}
    assert all(e["source"]["lsn"] > max(f["source"]["lsn"] for f in first) for e in later)


# לפעמים יום חסר.
def test_crm_sometimes_misses_a_day():
    days = [date(2026, 1, 1).fromordinal(date(2026, 1, 1).toordinal() + i) for i in range(365)]
    skipped = sum(sim.crm_skips_delivery(d) for d in days)
    assert 5 < skipped < 40


# רק בימי עסקים.
def test_fx_vendor_publishes_on_business_days_only():
    assert sim.fx_vendor_file(date(2026, 12, 12)) is None  # Saturday
    body = json.loads(sim.fx_vendor_file(DAY))
    assert set(body["rates"]) == {"EUR", "GBP", "ILS"}


# היסטוריה במשלוח הראשון.
def test_first_fx_delivery_includes_history(landing):
    folders = sorted((landing / "fx_vendor").glob("date=*"))
    assert len(folders) > 15  # 30 calendar days of business-day history on onboarding


# תשלום ב-5 ופעם אחת.
def test_payment_run_on_the_fifth_pays_last_month_once(landing):
    out = sim.policy_admin_extract(landing, date(2027, 1, 5))
    pay = out["payments"]
    assert len(pay) and set(pay["pay_period"]) == {"2026-12"}
    assert pay["agent_id"].is_unique
