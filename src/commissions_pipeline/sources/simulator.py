# מה הקובץ: סימולטור של ארבע מערכות מקור, שמספק יום עסקים אחד בכל ריצה.
# למה הוא כאן: כדי לתרגל בעיות אמיתיות: כפילויות, איחורים, שורות שבורות, מחיקות ומשלוח שלא הגיע.
# מה נכנס: תאריך ריצה ותיקיית נחיתה (וגם מה שכבר נמסר בעבר).
# מה יוצא: קובצי CSV, JSON Lines ו-CDC, וקובץ _SUCCESS בכל תיקייה.
# דטרמיניסטי: אותו תאריך מייצר תמיד אותם קבצים, וכך אפשר לבדוק שהרצה חוזרת לא משנה דבר.

"""Daily source-system simulator: delivers one business day of data from four systems.

Run once per day (job ``source_systems_daily``, 19:30 Asia/Jerusalem) before the platform's
own daily run at 20:00. Each system has a different delivery pattern on purpose, because
that is what makes multi-source platforms hard:

=====================  ==================  ==============================================
system                 format              behaviour (and the edge cases it injects)
=====================  ==================  ==============================================
Policy Admin (PAS)     CSV extract, daily  new policies + commissions; re-sent policy rows
                                           as corrections (cancellations -> chargebacks);
                                           null premiums; duplicate rows. On the 5th the
                                           finance system adds last month's payment run.
Payments gateway       JSON Lines events   at-least-once delivery (duplicate event_ids),
                                           late events (yesterday's events in today's
                                           file), orphan events (unknown policy), a
                                           truncated/malformed line, new fields appearing
                                           (schema evolution), multi-currency amounts.
Agent CRM              CDC (Debezium-ish)  initial snapshot (op=r), then c/u/d events,
                                           shuffled out of order, duplicate events,
                                           update-before-insert, deletes, and some days no
                                           delivery at all (backlog arrives next day).
Treasury FX vendor     JSON file           business days only (no weekend file).
=====================  ==================  ==============================================

Determinism: everything is seeded by the run date, so re-running a date rewrites the same
files byte for byte. That is what makes the downstream pipeline's idempotency testable.

Usage:
    python -m commissions_pipeline.sources.simulator --run-date 2026-12-14 \
        --landing-dir data/landing
"""

from __future__ import annotations

import argparse
import json
import math
import os
import random
import zlib
from datetime import date, datetime, timedelta
from pathlib import Path

import pandas as pd

from commissions_pipeline.config import CHARGEBACK_WINDOW_DAYS, OVERRIDE_COMMISSION_RATE
from commissions_pipeline.ingestion.generate_synthetic_data import CHARGEBACK_REASONS, PRODUCTS, gen_payments
from commissions_pipeline.sources.layout import (
    CRM_CDC,
    FX_VENDOR,
    PAYMENT_GATEWAY,
    POLICY_ADMIN,
    QUOTE_CURRENCIES,
    SUCCESS_MARKER,
    raw_dir,
)

# --- shared helpers -----------------------------------------------------------------------


# זרע (seed) קבוע לפי תאריך. hash של Python משתנה בין הרצות, ולכן משתמשים ב-crc32.
def _seed(run_date: date, salt: str) -> int:
    """Stable across processes (unlike hash()), so a date always produces the same data."""
    return zlib.crc32(f"{run_date.isoformat()}:{salt}".encode())


# מחולל מספרים אקראיים עם אותו זרע.
def _rng(run_date: date, salt: str) -> random.Random:
    return random.Random(_seed(run_date, salt))


# חלוקה קבועה של מפתח לקבוצות, למשל איזה לקוח משלם באיזה מטבע.
def _stable_bucket(key: str, buckets: int) -> int:
    return zlib.crc32(key.encode()) % buckets


# תאריך קצר לבניית מזהים.
def _yymmdd(d: date) -> str:
    return d.strftime("%y%m%d")


# כתיבה אטומית: כותבים לקובץ זמני ואז משנים שם, כך שאף אחד לא קורא קובץ חצי כתוב.
def _write_text_atomically(path: Path, text: str) -> None:
    """Write to a hidden temp name, then rename: readers never see a half-written file.

    Spark and Auto Loader ignore files whose names start with ``_`` or ``.``.
    """
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.inprogress")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


# מסמן שהמשלוח הושלם.
def _mark_delivered(folder: Path) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    (folder / SUCCESS_MARKER).write_text("", encoding="utf-8")


# קורא את כל קובצי ה-CSV בתיקייה, הכול כטקסט.
def _read_csvs(folder: Path) -> pd.DataFrame:
    files = sorted(folder.rglob("*.csv")) if folder.exists() else []
    if not files:
        return pd.DataFrame()
    return pd.concat([pd.read_csv(f, dtype=str) for f in files], ignore_index=True)


# הצילום האחרון של טבלת ייחוס.
def _latest_reference(landing: Path, name: str) -> pd.DataFrame:
    root = Path(raw_dir(str(landing))) / "reference" / name
    snapshots = sorted(p for p in root.glob("full_load_date=*") if p.is_dir())
    if not snapshots:
        raise FileNotFoundError(f"no reference snapshot under {root}: run the seed job (commissions_generate) first")
    return _read_csvs(snapshots[-1])


# --- FX: one deterministic "true" rate path shared by the vendor and the gateway -----------

# שערי בסיס. הספק ושער התשלומים מבוססים על אותו מסלול שערים.
FX_ANCHOR = {"EUR": 0.93, "GBP": 0.777, "ILS": 3.32}  # USD -> quote, ECB mid-Dec 2026


# שער חלק עם קצת רעש יומי, זהה בכל הרצה.
def reference_rate(currency: str, on: date) -> float:
    """Smooth, deterministic USD->currency path with a little daily noise."""
    if currency == "USD":
        return 1.0
    t = on.toordinal()
    wave = 0.006 * math.sin(t / 23.0 + _stable_bucket(currency, 7))
    noise = (_rng(on, f"fx:{currency}").random() - 0.5) * 0.004
    return round(FX_ANCHOR[currency] * (1 + wave + noise), 6)


# רוב הלקוחות משלמים בדולר, וחלקם באירו, לירה שטרלינג או שקל.
def customer_currency(policy_id: str) -> str:
    """Most customers pay in USD; some cross-border customers pay in EUR, GBP or ILS."""
    b = _stable_bucket(policy_id, 100)
    return "USD" if b < 85 else "EUR" if b < 92 else "GBP" if b < 97 else "ILS"


# --- Policy Admin System (CSV) -------------------------------------------------------------


# הדרגה של סוכן בתאריך מסוים (לפי ההיסטוריה).
def _tier_on(tiers: pd.DataFrame, agent_id: str, on: date) -> str:
    rows = tiers[tiers["agent_id"] == agent_id]
    for r in rows.itertuples(index=False):
        start = date.fromisoformat(r.effective_start_date)
        end = date.fromisoformat(r.effective_end_date) if isinstance(r.effective_end_date, str) else None
        if start <= on and (end is None or on <= end):
            return r.tier
    return "Bronze"


# שיעור העמלה מתוכנית העמלה שהייתה בתוקף באותו יום.
def _plan_rate(plans: pd.DataFrame, product: str, tier: str, on: date, fallback: float) -> float:
    cand = plans[
        (plans["product_id"] == product) & (plans["agent_tier"] == tier) & (plans["transaction_type"] == "New Business")
    ]
    for r in cand.itertuples(index=False):
        start = date.fromisoformat(r.effective_start_date)
        end = date.fromisoformat(r.effective_end_date) if isinstance(r.effective_end_date, str) else None
        if start <= on and (end is None or on <= end):
            return float(r.commission_rate)
    return fallback


# מערכת הפוליסות: פוליסות חדשות, עמלות, ביטולים ותשלומי חודש קודם.
def policy_admin_extract(landing: Path, run_date: date) -> dict[str, pd.DataFrame]:
    """New business written today, plus corrections (cancellations) of recent policies."""
    rng = _rng(run_date, "pas")
    agents = _latest_reference(landing, "agents").drop_duplicates("agent_id")
    tiers = _latest_reference(landing, "agent_tier_history")
    plans = _latest_reference(landing, "commission_plans")
    active = agents[agents["agent_status"] == "Active"].sort_values("agent_id")
    upline = dict(zip(agents["agent_id"], agents["upline_agent_id"]))

    policies, txns, chargebacks = [], [], []
    d = _yymmdd(run_date)
    # בין 15 ל-45 פוליסות חדשות ביום. כאחוז מהן בלי פרמיה, כדי שבדיקות האיכות יתפסו אותן.
    for i in range(1, rng.randint(15, 45) + 1):
        agent = active.iloc[rng.randrange(len(active))]
        product, _, _, base_rate, lo, hi = rng.choice(PRODUCTS)
        premium = round(rng.uniform(lo, hi), 2)
        policy_id = f"POL{d}{i:03d}"
        null_premium = rng.random() < 0.01  # messy source: Silver DQ quarantines it
        policies.append(
            {
                "policy_id": policy_id,
                "policy_number": f"{product}-{d}{i:03d}",
                "customer_id": f"cus_{zlib.crc32(policy_id.encode()):08x}",
                "product_id": product,
                "agent_id": agent["agent_id"],
                "issue_date": run_date.isoformat(),
                "policy_start_date": run_date.isoformat(),
                "cancel_date": None,
                "annual_premium": None if null_premium else premium,
                "policy_status": "Active",
            }
        )
        if null_premium:
            continue
        tier = _tier_on(tiers, agent["agent_id"], run_date)
        rate = _plan_rate(plans, product, tier, run_date, base_rate)
        amount = round(premium * rate, 2)
        txns.append(
            {
                "transaction_id": f"TXN{d}{len(txns) + 1:04d}",
                "policy_id": policy_id,
                "agent_id": agent["agent_id"],
                "product_id": product,
                "transaction_type": "New Business",
                "transaction_date": run_date.isoformat(),
                "premium_amount": premium,
                "commission_rate": rate,
                "commission_amount": amount,
            }
        )
        # לסוכן שמעל בהיררכיה נרשמת עמלת override.
        up = upline.get(agent["agent_id"])
        if isinstance(up, str) and up:
            txns.append(
                {
                    "transaction_id": f"TXN{d}{len(txns) + 1:04d}",
                    "policy_id": policy_id,
                    "agent_id": up,
                    "product_id": product,
                    "transaction_type": "Override",
                    "transaction_date": run_date.isoformat(),
                    "premium_amount": premium,
                    "commission_rate": OVERRIDE_COMMISSION_RATE,
                    "commission_amount": round(amount * OVERRIDE_COMMISSION_RATE, 2),
                }
            )

    # תיקונים: מדי כמה ימים פוליסה מתבטלת. אם זה בתוך חלון ה-chargeback, העמלה נלקחת בחזרה.
    # Corrections: about every third day a recently written policy is cancelled. PAS re-sends
    # the whole policy row (same policy_id, newer file), and a chargeback claws the
    # commission back when the cancellation falls inside the chargeback window.
    if rng.random() < 0.35:
        recent = _recent_daily(landing, "policies", run_date, days=60)
        recent = recent[recent["policy_status"] == "Active"] if len(recent) else recent
        if len(recent):
            victim = recent.iloc[rng.randrange(len(recent))].to_dict()
            victim.update(policy_status="Cancelled", cancel_date=run_date.isoformat())
            policies.append(victim)
            issued = date.fromisoformat(victim["issue_date"])
            nb = _recent_daily(landing, "commission_transactions", run_date, days=60)
            nb = (
                nb[(nb["policy_id"] == victim["policy_id"]) & (nb["transaction_type"] == "New Business")]
                if len(nb)
                else nb
            )
            if len(nb) and (run_date - issued).days <= CHARGEBACK_WINDOW_DAYS:
                orig = nb.iloc[0]
                chargebacks.append(
                    {
                        "chargeback_id": f"CBK{d}01",
                        "original_transaction_id": orig["transaction_id"],
                        "policy_id": victim["policy_id"],
                        "agent_id": orig["agent_id"],
                        "chargeback_date": run_date.isoformat(),
                        "chargeback_reason": rng.choice(CHARGEBACK_REASONS),
                        "chargeback_amount": -abs(float(orig["commission_amount"])),
                    }
                )

    pol = pd.DataFrame(policies)
    # לפעמים שורה חוזרת פעמיים, כמו שקורה בייצוא אמיתי.
    if len(pol) > 5 and rng.random() < 0.5:  # the extract sometimes repeats a row
        pol = pd.concat([pol, pol.sample(n=1, random_state=_seed(run_date, "dup"))])
    out = {"policies": pol, "commission_transactions": pd.DataFrame(txns)}
    if chargebacks:
        out["chargebacks"] = pd.DataFrame(chargebacks)
    if run_date.day == 5:
        out["payments"] = finance_payment_run(landing, run_date, out)
    return out


# מה שהסימולטור עצמו שלח בימים האחרונים.
def _recent_daily(landing: Path, table: str, run_date: date, days: int) -> pd.DataFrame:
    """Rows this simulator delivered for `table` in the `days` before `run_date`."""
    root = Path(raw_dir(str(landing))) / table
    frames = []
    for folder in sorted(root.glob("ingest_date=*")):
        d = date.fromisoformat(folder.name.split("=", 1)[1])
        if run_date - timedelta(days=days) <= d < run_date:
            frames.append(_read_csvs(folder))
    frames = [f for f in frames if len(f)]
    return pd.concat(frames, ignore_index=True) if frames else pd.DataFrame()


# ריצת השכר ב-5 בחודש. סוכן שכבר שולם על התקופה לא משולם שוב (אידמפוטנטיות).
def finance_payment_run(landing: Path, run_date: date, today: dict[str, pd.DataFrame]) -> pd.DataFrame:
    """On the 5th, finance pays last month's commissions from whatever had landed by then.

    Agents that already have a payment for the period (e.g. from the historical seed) are
    not paid twice: a payment run must be idempotent per (agent, period).
    """
    period = (run_date.replace(day=1) - timedelta(days=1)).strftime("%Y-%m")
    raw = Path(raw_dir(str(landing)))
    txn = pd.concat([_read_csvs(raw / "commission_transactions"), today["commission_transactions"]], ignore_index=True)
    cbs = _read_csvs(raw / "chargebacks")
    for frame, col in ((txn, "transaction_date"), (cbs, "chargeback_date")):
        if len(frame):
            frame.drop(frame[~frame[col].astype(str).str.startswith(period)].index, inplace=True)
    paid = _read_csvs(raw / "payments")
    if len(paid) and len(txn):
        already = set(paid.loc[paid["pay_period"] == period, "agent_id"])
        txn = txn[~txn["agent_id"].isin(already)]
        if len(cbs):
            cbs = cbs[~cbs["agent_id"].isin(already)].copy()
    if not len(txn):
        return pd.DataFrame()
    txn = txn.drop_duplicates("transaction_id").copy()
    txn["commission_amount"] = txn["commission_amount"].astype(float)
    if len(cbs):
        cbs["chargeback_amount"] = cbs["chargeback_amount"].astype(float)
    else:
        cbs = pd.DataFrame(columns=["agent_id", "chargeback_date", "chargeback_amount"])
    pay = gen_payments(_rng(run_date, "finance"), None, txn, cbs)
    pay["payment_id"] = [f"PAY{run_date.strftime('%y%m')}{i:05d}" for i in range(1, len(pay) + 1)]
    return pay


# --- Payments gateway (JSON Lines events) --------------------------------------------------


# פוליסות פעילות שאפשר לגבות עליהן.
def _billable_policies(landing: Path) -> pd.DataFrame:
    pol = _read_csvs(Path(raw_dir(str(landing))) / "policies")
    if not len(pol):
        return pol
    pol = pol.drop_duplicates("policy_id", keep="last")
    pol = pol[pol["policy_status"].isin(["Active", "Renewed"]) & pol["annual_premium"].notna()]
    pol = pol[pol["policy_start_date"].notna()]
    pol["start"] = pd.to_datetime(pol["policy_start_date"], errors="coerce").dt.date
    return pol[pol["start"].notna()]


# גבייה חודשית ביום של תאריך ההתחלה, עם טיפול בחודשים קצרים.
def _bills_on(start: date, on: date) -> bool:
    """Monthly billing on the start date's day of month (clamped to short months)."""
    if start > on:
        return False
    last_day = (on.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)
    return start.day == on.day or (start.day > last_day.day and on.day == last_day.day)


# אירועי הגבייה של יום: חיובים, כישלונות, החזרים, ולפעמים פוליסה שאין לנו (orphan, יתומה).
def gateway_events_for(policies: pd.DataFrame, on: date) -> list[dict]:
    """All events the gateway produced on `on`, each tagged with whether it is sent late."""
    rng = _rng(on, "gateway")
    events = []
    billed = policies[[_bills_on(s, on) for s in policies["start"]]] if len(policies) else policies
    for p in billed.sort_values("policy_id").itertuples(index=False):
        currency = customer_currency(p.policy_id)
        usd = float(p.annual_premium) / 12
        value = round(usd * reference_rate(currency, on), 2)
        failed = rng.random() < 0.04
        ts = datetime(on.year, on.month, on.day, rng.randint(0, 23), rng.randint(0, 59), rng.randint(0, 59))
        event_id = f"evt_{zlib.crc32(f'{p.policy_id}:{on}'.encode()):08x}"
        payload = {
            "policy_id": p.policy_id,
            "customer_id": p.customer_id,
            "billing_period": on.strftime("%Y-%m"),
            "amount": {"value": f"{value:.2f}", "currency": currency},
            "failure_reason": (rng.choice(["card_declined", "insufficient_funds", "expired_card"]) if failed else None),
        }
        events.append(
            {
                "event_id": event_id,
                "event_type": "premium.failed" if failed else "premium.charged",
                "occurred_at": ts.isoformat() + "Z",
                "gateway_reference": f"gw_{zlib.crc32(event_id.encode()):08x}",
                "payload": payload,
                "_late": rng.random() < 0.03,
            }
        )
        if not failed and rng.random() < 0.005:  # customer refunded the same day
            refund_id = f"evt_{zlib.crc32(f'{p.policy_id}:{on}:refund'.encode()):08x}"
            events.append(
                {
                    "event_id": refund_id,
                    "event_type": "premium.refunded",
                    "occurred_at": (ts + timedelta(hours=1)).isoformat() + "Z",
                    "gateway_reference": f"gw_{zlib.crc32(refund_id.encode()):08x}",
                    "payload": {**payload, "failure_reason": None},
                    "_late": False,
                }
            )
    if events and rng.random() < 0.5:  # a charge for a policy the PAS never sent us
        ghost = dict(events[0], event_id=f"evt_orphan_{_yymmdd(on)}", _late=False)
        ghost["payload"] = {**events[0]["payload"], "policy_id": "POL_UNKNOWN_" + _yymmdd(on)}
        events.append(ghost)
    return events


# הקובץ של היום: אירועי היום, איחורים מאתמול, כפילויות ולפעמים שורה קטועה.
def payment_gateway_file(landing: Path, run_date: date) -> list[str]:
    """Today's on-time events + yesterday's late ones, with duplicates and one bad line."""
    rng = _rng(run_date, "gateway-delivery")
    policies = _billable_policies(landing)
    today = [e for e in gateway_events_for(policies, run_date) if not e["_late"]]
    late = [e for e in gateway_events_for(policies, run_date - timedelta(days=1)) if e["_late"]]
    events = today + late
    events += [e for e in today if rng.random() < 0.02]  # at-least-once: redelivered events
    # בערך פעם בשבוע מופיע שדה חדש, כדי לתרגל schema evolution (שינוי מבנה).
    evolve = _stable_bucket(run_date.isoformat(), 7) == 0  # the gateway ships a new field
    lines = []
    for e in events:
        body = {k: v for k, v in e.items() if k != "_late"}
        if evolve:
            body["risk_score"] = round(rng.random(), 3)
        lines.append(json.dumps(body, separators=(",", ":")))
    rng.shuffle(lines)
    if lines and rng.random() < 0.3:
        lines.insert(rng.randrange(len(lines)), lines[0][: len(lines[0]) // 2])  # truncated
    return lines


# --- Agent CRM (CDC) -----------------------------------------------------------------------

# השדות שה-CRM שולח.
CRM_FIELDS = ("agent_id", "email", "phone", "agent_status", "agency_id")


# טלפון מדומה וקבוע לכל סוכן.
def _phone(agent_id: str, version: int = 0) -> str:
    n = zlib.crc32(f"{agent_id}:{version}".encode()) % 10_000_000
    return f"+1-555-{n // 10000:03d}-{n % 10000:04d}"


# lsn: מספר עולה שמסדר את השינויים, כמו ביומן של מסד נתונים.
def _lsn(on: date, i: int) -> int:
    return on.toordinal() * 1_000_000 + i


# אירוע שינוי בסגנון Debezium: סוג הפעולה, המצב לפני והמצב אחרי.
def _event(op: str, on: date, i: int, before: dict | None, after: dict | None) -> dict:
    ts = int(datetime(on.year, on.month, on.day, 9).timestamp() * 1000) + i * 1000
    return {
        "op": op,
        "ts_ms": ts,
        "source": {"system": "agent-crm", "table": "crm.agents", "lsn": _lsn(on, i)},
        "before": before,
        "after": after,
    }


# משחזר את מצב ה-CRM על ידי הפעלה מחדש של כל השינויים לפי הסדר (replay).
def crm_state_before(landing: Path, run_date: date) -> dict[str, dict]:
    """Replay every delivered CDC file before `run_date` (by LSN) to get the CRM's state."""
    events = []
    for f in sorted((landing / "crm_cdc").glob("date=*/*.jsonl")):
        if date.fromisoformat(f.parent.name.split("=", 1)[1]) >= run_date:
            continue
        for line in f.read_text(encoding="utf-8").splitlines():
            try:
                events.append(json.loads(line))
            except json.JSONDecodeError:
                continue
    state: dict[str, dict] = {}
    for e in sorted(events, key=lambda e: e["source"]["lsn"]):
        if e["op"] == "d":
            state.pop(e["before"]["agent_id"], None)
        else:
            state[e["after"]["agent_id"]] = e["after"]
    return state


# השינויים של יום אחד. בפעם הראשונה נשלח צילום ראשוני של כל הסוכנים (op=r).
def crm_changes_on(landing: Path, on: date, state: dict[str, dict]) -> list[dict]:
    """The CRM's change events for one day, given its state at the start of that day."""
    rng = _rng(on, "crm")
    events: list[dict] = []
    i = 0

    def nxt() -> int:
        nonlocal i
        i += 1
        return i

    if not state:  # first delivery ever: Debezium-style initial snapshot (op = r)
        agents = _latest_reference(landing, "agents").drop_duplicates("agent_id")
        for a in agents.sort_values("agent_id").itertuples(index=False):
            row = {
                "agent_id": a.agent_id,
                "email": a.email if isinstance(a.email, str) else None,
                "phone": _phone(a.agent_id),
                "agent_status": a.agent_status,
                "agency_id": a.agency_id,
            }
            events.append(_event("r", on, nxt(), None, row))
            state = {**state, a.agent_id: row}

    live = sorted(state)
    agencies = sorted({r["agency_id"] for r in state.values()})
    for _ in range(rng.randint(3, 12)):
        agent_id = rng.choice(live)
        before = state[agent_id]
        after = dict(before)
        change = rng.choice(["email", "phone", "status", "agency"])
        if change == "email":
            local = agent_id.lower()
            after["email"] = f"{local}.{rng.randint(1, 99)}@{rng.choice(['outlook.com', 'agencymail.com'])}"
        elif change == "phone":
            after["phone"] = _phone(agent_id, rng.randint(1, 10_000))
        elif change == "status" and before["agent_status"] in ("Active", "Suspended"):
            after["agent_status"] = "Suspended" if before["agent_status"] == "Active" else "Active"
        else:
            after["agency_id"] = rng.choice(agencies)
        events.append(_event("u", on, nxt(), before, after))
        state = {**state, agent_id: after}

    # עובד חדש: נוצר ומתעדכן מיד, ולכן העדכון עלול להגיע לפני היצירה.
    if rng.random() < 0.25:  # a new hire is created and immediately updated
        new_id = f"AGT9{_yymmdd(on)}"
        created = {
            "agent_id": new_id,
            "email": f"{new_id.lower()}@agencymail.com",
            "phone": _phone(new_id),
            "agent_status": "Active",
            "agency_id": rng.choice(agencies),
        }
        events.append(_event("c", on, nxt(), None, created))
        events.append(_event("u", on, nxt(), created, {**created, "phone": _phone(new_id, 1)}))

    # בקשת מחיקה לפי חוקי פרטיות: ה-CRM מוחק את הרשומה.
    if rng.random() < 0.07:  # right-to-erasure request: the CRM hard-deletes the record
        gone = rng.choice(live)
        events.append(_event("d", on, nxt(), state[gone], None))
    return events


# בערך יום מתוך עשרים, הייצוא של ה-CRM נכשל ושום דבר לא מגיע.
def crm_skips_delivery(on: date) -> bool:
    """About one day in twenty the CRM export job fails and nothing is delivered."""
    return _stable_bucket(f"crm-skip:{on.isoformat()}", 20) == 0


# מרכיב את קובץ ה-CDC: כולל פיגור מאתמול, כפילויות וסדר מעורבב.
def crm_cdc_file(landing: Path, run_date: date) -> list[str]:
    state = crm_state_before(landing, run_date)
    events = []
    yesterday = run_date - timedelta(days=1)
    if crm_skips_delivery(yesterday) and state:
        # Yesterday's export failed: today's file carries yesterday's backlog as well.
        events += crm_changes_on(landing, yesterday, dict(state))
        for e in sorted(events, key=lambda e: e["source"]["lsn"]):
            if e["op"] == "d":
                state.pop(e["before"]["agent_id"], None)
            else:
                state[e["after"]["agent_id"]] = e["after"]
    events += crm_changes_on(landing, run_date, state)
    rng = _rng(run_date, "crm-delivery")
    if events and rng.random() < 0.5:
        events.append(rng.choice(events))  # the connector re-sent an event
    lines = [json.dumps(e, separators=(",", ":")) for e in events]
    snapshot = [x for x in lines if '"op":"r"' in x]
    changes = [x for x in lines if '"op":"r"' not in x]
    rng.shuffle(changes)  # partitions of the change topic arrive interleaved
    return snapshot + changes


# --- Treasury FX vendor --------------------------------------------------------------------


# ספק השערים לא מפרסם בסוף שבוע.
def fx_vendor_file(run_date: date) -> str | None:
    if run_date.weekday() >= 5:  # no publication on Saturday/Sunday
        return None
    return json.dumps(
        {
            "provider": "treasury-fx-vendor",
            "as_of": run_date.isoformat(),
            "base": "USD",
            "rates": {c: reference_rate(c, run_date) for c in QUOTE_CURRENCIES},
        }
    )


# --- orchestration of one simulated day ---------------------------------------------------


# מפעיל את כל המקורות ליום אחד.
def simulate_day(
    landing_dir: str, run_date: date, skip: frozenset[str] = frozenset(), chaos: bool = True
) -> dict[str, int]:
    """Deliver everything the source systems send for `run_date`. Returns counts per feed."""
    landing = Path(landing_dir)
    counts: dict[str, int] = {}

    if POLICY_ADMIN.name not in skip:
        tables = policy_admin_extract(landing, run_date)
        folders = []
        for name, df in tables.items():
            if not len(df):
                continue
            folder = Path(raw_dir(landing_dir)) / name / f"ingest_date={run_date.isoformat()}"
            _write_text_atomically(folder / f"{name}_{run_date.isoformat()}.csv", df.to_csv(index=False))
            counts[f"{POLICY_ADMIN.name}.{name}"] = len(df)
            folders.append(folder)
        # קובצי ה-SUCCESS נכתבים רק אחרי כל הקבצים, וזה של הפוליסות אחרון.
        # Markers only after every file is written; policies' marker (the one the arrival
        # sensor checks) goes last, so "delivered" really means "all of it is there".
        policies_folder = Path(POLICY_ADMIN.delivery_dir(landing_dir, run_date))
        for folder in [f for f in folders if f != policies_folder] + [policies_folder]:
            _mark_delivered(folder)

    if PAYMENT_GATEWAY.name not in skip:
        lines = payment_gateway_file(landing, run_date)
        folder = Path(PAYMENT_GATEWAY.delivery_dir(landing_dir, run_date))
        _write_text_atomically(folder / f"events_{run_date.isoformat()}.jsonl", "\n".join(lines) + "\n")
        _mark_delivered(folder)
        counts[PAYMENT_GATEWAY.name] = len(lines)

    crm_down = chaos and crm_skips_delivery(run_date)
    if CRM_CDC.name not in skip and not crm_down:
        lines = crm_cdc_file(landing, run_date)
        folder = Path(CRM_CDC.delivery_dir(landing_dir, run_date))
        _write_text_atomically(folder / f"agents_cdc_{run_date.isoformat()}.jsonl", "\n".join(lines) + "\n")
        _mark_delivered(folder)
        counts[CRM_CDC.name] = len(lines)

    if FX_VENDOR.name not in skip:
        # Onboarding: the vendor's first delivery includes 30 days of history, so the very
        # first run has rates even when it falls on a weekend (cold-start edge case).
        first = not (landing / FX_VENDOR.folder.split("/")[0]).exists()
        days = [run_date - timedelta(days=n) for n in range(30, 0, -1)] if first else []
        delivered = 0
        for day in [*days, run_date]:
            fx = fx_vendor_file(day)
            if fx is None:
                continue
            folder = Path(FX_VENDOR.delivery_dir(landing_dir, day))
            _write_text_atomically(folder / f"rates_{day.isoformat()}.json", fx + "\n")
            _mark_delivered(folder)
            delivered += 1
        if delivered:
            counts[FX_VENDOR.name] = delivered
    return counts


# שורת פקודה, כולל --skip כדי לתרגל משלוח חסר.
def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run-date", default="", help="business date to deliver (YYYY-MM-DD); empty = today")
    parser.add_argument("--landing-dir", required=True, help="landing volume root")
    parser.add_argument(
        "--skip",
        default="",
        help="comma-separated sources to NOT deliver (policy_admin,payment_gateway,crm_cdc,fx_vendor)"
        " - for rehearsing a missing delivery",
    )
    parser.add_argument("--no-chaos", action="store_true", help="disable random missed deliveries")
    args = parser.parse_args(argv)

    from commissions_pipeline.orchestration.check_sources import resolve_run_date

    run_date = resolve_run_date(args.run_date)
    skip = frozenset(s.strip() for s in args.skip.split(",") if s.strip())
    counts = simulate_day(args.landing_dir, run_date, skip, chaos=not args.no_chaos)
    print(f"Delivered {run_date}:")
    for feed, n in counts.items():
        print(f"  {feed:>40s}: {n:>6,}")
    missing = {s.name for s in (POLICY_ADMIN, PAYMENT_GATEWAY, CRM_CDC)} - {k.split(".")[0] for k in counts}
    if missing:
        print(f"  not delivered today: {', '.join(sorted(missing))}")


if __name__ == "__main__":
    main()
