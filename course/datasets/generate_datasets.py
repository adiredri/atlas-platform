"""Generates the SQL academy datasets (course/datasets/*.yaml) from one small, hand-designed story.

Run: python course/datasets/generate_datasets.py   (writes the YAML files next to this script)

Every table mirrors a data contract of the pipeline (src/commissions_pipeline/contracts/*.yaml), with fewer rows
and a few planted problems that the lessons and problems then hunt for: duplicate versions, missing emails,
tier changes, cancelled policies, reconciliation breaks, a missing exchange rate, event retries.
The output is deterministic: running it twice gives identical files.
"""

from __future__ import annotations

import json
import random
from datetime import date, datetime, timedelta
from pathlib import Path

OUT = Path(__file__).resolve().parent
rng = random.Random(2026)


def d(s: str) -> date:
    return date.fromisoformat(s)


def iso(x: date) -> str:
    return x.isoformat()


# ---------------------------------------------------------------- agencies, agents, products
AGENCIES = [
    ("AGY01", "Northwind Insurance Group", "Independent", "Northeast"),
    ("AGY02", "Pacific Shield Agency", "Captive", "West"),
    ("AGY03", "Lakeside Partners", "Independent", "Midwest"),
]

# agent_id, first, last, email, hire, termination, status, license_state, agency, upline
AGENTS = [
    ("AGT001", "Noa", "Levi", "noa.levi@example.com", "2019-03-04", None, "Active", "NY", "AGY01", None),
    ("AGT002", "Daniel", "Mizrahi", "daniel.mizrahi@example.com", "2020-06-15", None, "Active", "NY", "AGY01", "AGT001"),
    ("AGT003", "Maya", "Katz", "maya.katz@example.com", "2021-01-11", None, "Active", "CA", "AGY02", None),
    ("AGT004", "Omer", "Peretz", "omer.peretz@example.com", "2021-09-01", None, "Active", "CA", "AGY02", "AGT003"),
    ("AGT005", "Tamar", "Biton", "tamar.biton@example.com", "2022-02-14", None, "Active", "TX", "AGY02", "AGT003"),
    ("AGT006", "Yossi", "Azulay", None, "2022-05-30", "2026-08-31", "Terminated", "IL", "AGY03", None),
    ("AGT007", "Lior", "Friedman", "lior.friedman@example.com", "2022-11-07", None, "Active", "IL", "AGY03", "AGT006"),
    ("AGT008", "Shira", "Dahan", "shira.dahan@example.com", "2023-03-20", None, "Active", "FL", "AGY01", "AGT002"),
    ("AGT009", "Amir", "Cohen", "amir.cohen@example.com", "2023-08-01", None, "Active", "NY", "AGY01", "AGT002"),
    ("AGT010", "Rotem", "Shapiro", None, "2024-01-15", None, "On Leave", "TX", "AGY02", "AGT005"),
    ("AGT011", "Gal", "Navon", "gal.navon@example.com", "2024-04-22", None, "Active", "IL", "AGY03", "AGT007"),
    ("AGT012", "Eden", "Barak", "eden.barak@example.com", "2025-02-03", None, "Active", "CA", "AGY02", "AGT004"),
    ("AGT013", "Itai", "Golan", "itai.golan@example.com", "2025-09-15", None, "Active", "FL", "AGY01", "AGT008"),
    ("AGT014", "Roni", "Segal", None, "2026-03-02", None, "Active", "NY", "AGY01", "AGT009"),
]
UPLINE = {a[0]: a[9] for a in AGENTS}

# product_id, name, line of business, base rate, premium low, premium high
PRODUCTS = [
    ("AUTO", "Personal Auto", "Property & Casualty", 0.12, 800, 2600),
    ("HOME", "Homeowners", "Property & Casualty", 0.15, 900, 3200),
    ("RENT", "Renters", "Property & Casualty", 0.15, 120, 400),
    ("UMB", "Personal Umbrella", "Property & Casualty", 0.10, 200, 600),
    ("LTERM", "Term Life", "Life", 0.55, 300, 2500),
    ("LWHOLE", "Whole Life", "Life", 0.70, 1200, 8000),
    ("HLTH", "Supplemental Health", "Health", 0.20, 600, 3600),
]
PBY = {p[0]: p for p in PRODUCTS}
TIER_MULT = {"Bronze": 0.80, "Silver": 1.00, "Gold": 1.15, "Platinum": 1.30}

# ---------------------------------------------------------------- tier history (SCD2)
# agent -> list of (tier, start); the last one is current
TIER_PATH = {
    "AGT001": [("Gold", "2019-03-04"), ("Platinum", "2024-01-01")],
    "AGT002": [("Silver", "2020-06-15"), ("Gold", "2026-09-01")],
    "AGT003": [("Silver", "2021-01-11"), ("Gold", "2023-07-01")],
    "AGT004": [("Bronze", "2021-09-01"), ("Silver", "2026-10-01")],
    "AGT005": [("Bronze", "2022-02-14"), ("Silver", "2024-03-01")],
    "AGT006": [("Silver", "2022-05-30")],
    "AGT007": [("Bronze", "2022-11-07"), ("Silver", "2025-01-01")],
    "AGT008": [("Bronze", "2023-03-20"), ("Silver", "2024-06-01"), ("Gold", "2026-11-01")],
    "AGT009": [("Silver", "2023-08-01"), ("Gold", "2025-04-01"), ("Silver", "2026-10-15")],
    "AGT010": [("Bronze", "2024-01-15")],
    "AGT011": [("Bronze", "2024-04-22")],
    "AGT012": [("Bronze", "2025-02-03")],
    "AGT013": [("Bronze", "2025-09-15")],
    "AGT014": [("Bronze", "2026-03-02")],
}


def tier_rows():
    rows = []
    for agent, path in TIER_PATH.items():
        for i, (tier, start) in enumerate(path):
            nxt = path[i + 1][1] if i + 1 < len(path) else None
            end = iso(d(nxt) - timedelta(days=1)) if nxt else None
            rows.append([agent, tier, start, end, nxt is None])
    return rows


def tier_on(agent: str, day: date) -> str:
    cur = TIER_PATH[agent][0][0]
    for tier, start in TIER_PATH[agent]:
        if d(start) <= day:
            cur = tier
    return cur


# ---------------------------------------------------------------- commission plans (rates over time)
PLANS = []
_pid = 0
for pid, _, _, base, _, _ in PRODUCTS:
    raised = pid in ("AUTO", "HOME", "LTERM")
    for tier, mult in TIER_MULT.items():
        for ttype, f in (("New Business", 1.0), ("Renewal", 0.5)):
            old = round(base * mult * f, 4)
            if raised:
                _pid += 1
                PLANS.append([f"PL{_pid:04d}", pid, tier, ttype, old, "2020-01-01", "2026-06-30"])
                _pid += 1
                PLANS.append([f"PL{_pid:04d}", pid, tier, ttype, round(old * 1.10, 4), "2026-07-01", None])
            else:
                _pid += 1
                PLANS.append([f"PL{_pid:04d}", pid, tier, ttype, old, "2020-01-01", None])


def plan_rate(product: str, tier: str, ttype: str, day: date) -> float:
    for _, p, t, tt, rate, s, e in PLANS:
        if p == product and t == tier and tt == ttype and d(s) <= day and (e is None or day <= d(e)):
            return rate
    raise KeyError((product, tier, ttype, day))


# ---------------------------------------------------------------- policies
POLICIES = []
SELLERS = [a[0] for a in AGENTS if a[0] not in ("AGT006",)]  # terminated agent sells nothing in the window
PRODUCT_WEIGHTS = ["AUTO"] * 4 + ["HOME"] * 3 + ["RENT"] * 2 + ["UMB"] + ["LTERM"] * 3 + ["LWHOLE"] + ["HLTH"] * 2

_n = 0


def add_policy(agent, product, issue, status="Active", cancel=None, premium=None):
    global _n
    _n += 1
    lo, hi = PBY[product][4], PBY[product][5]
    prem = premium if premium is not None else round(rng.uniform(lo, hi) / 10) * 10.0
    POLICIES.append(
        [f"POL{_n:04d}", f"PN-{26000 + _n}", f"C{rng.randint(1000, 9999)}", product, agent, issue, issue, cancel, float(prem), status]
    )


# 2025 policies that renew in Sep-Nov 2026 (issued on the same day a year earlier)
for agent, prod, issue in [
    ("AGT001", "HOME", "2025-09-12"), ("AGT002", "AUTO", "2025-09-25"), ("AGT003", "LTERM", "2025-10-08"),
    ("AGT005", "AUTO", "2025-10-19"), ("AGT007", "HOME", "2025-10-30"), ("AGT009", "LTERM", "2025-11-04"),
    ("AGT004", "HLTH", "2025-11-17"), ("AGT011", "AUTO", "2025-11-24"),
]:
    add_policy(agent, prod, issue)

# new business Aug-Nov 2026
span = (d("2026-08-03"), d("2026-11-27"))
for agent in SELLERS:
    for _ in range(rng.randint(3, 5)):
        issue = span[0] + timedelta(days=rng.randint(0, (span[1] - span[0]).days))
        while issue.weekday() >= 5:
            issue += timedelta(days=1)
        add_policy(agent, rng.choice(PRODUCT_WEIGHTS), iso(issue))

# planted stories ----------------------------------------------------------
# cancel some policies inside 90 days (they become chargebacks) and lapse / pend a few
def _pol(i):
    return POLICIES[i]


newbiz = [p for p in POLICIES if p[5] >= "2026-08-01"]
rng.shuffle(newbiz)
for p in newbiz[:7]:
    start = d(p[6])
    p[7] = iso(start + timedelta(days=rng.randint(12, 55)))
    p[9] = "Cancelled"
for p in newbiz[7:9]:
    p[9] = "Lapsed"
for p in sorted([p for p in POLICIES if p[5] >= "2026-11-20"], key=lambda r: r[0])[:2]:
    if p[9] == "Active":
        p[9] = "Pending"
POLICIES.sort(key=lambda p: (p[5], p[0]))
# renumber ids in date order so ids read like a timeline
_remap = {}
for i, p in enumerate(POLICIES, start=1):
    _remap[p[0]] = f"POL{i:04d}"
    p[0] = _remap[p[0]]
    p[1] = f"PN-{26000 + i}"

# ---------------------------------------------------------------- commission transactions
TX = []
_t = 0


def add_tx(policy_id, agent, product, ttype, day, premium, rate):
    global _t
    _t += 1
    TX.append([f"T{_t:04d}", policy_id, agent, product, ttype, iso(day), float(premium), float(rate), round(premium * rate, 2)])


for pol in POLICIES:
    pid, _, _, prod, agent, issue, start, cancel, prem, status = pol
    issue_d = d(issue)
    if status == "Pending":
        continue
    if issue_d >= d("2026-08-01"):
        rate = plan_rate(prod, tier_on(agent, issue_d), "New Business", issue_d)
        add_tx(pid, agent, prod, "New Business", issue_d, prem, rate)
        up = UPLINE[agent]
        if up:
            add_tx(pid, up, prod, "Override", issue_d, prem, 0.02)
    else:
        ren = issue_d.replace(year=2026)
        if d("2026-09-01") <= ren <= d("2026-11-30"):
            rate = plan_rate(prod, tier_on(agent, ren), "Renewal", ren)
            add_tx(pid, agent, prod, "Renewal", ren, prem, rate)
TX.sort(key=lambda t: (t[5], t[0]))
_old = {t[0]: f"T{i:04d}" for i, t in enumerate(TX, start=1)}
for t in TX:
    t[0] = _old[t[0]]

# plant two stale rates (an engine bug the lessons hunt for)
_stale = [t for t in TX if t[4] == "New Business" and t[5] >= "2026-09-01" and t[3] in ("AUTO", "HOME")][:2]
for t in _stale:
    t[7] = round(t[7] / 1.10, 4)
    t[8] = round(t[6] * t[7], 2)

# ---------------------------------------------------------------- chargebacks
REASONS = [
    "Free-look cancellation", "Non-payment of premium", "Policy rewritten with different carrier",
    "Underwriting rescission", "Customer requested cancellation",
]
CB = []
for pol in POLICIES:
    if pol[9] == "Cancelled":
        nb = next((t for t in TX if t[1] == pol[0] and t[4] == "New Business"), None)
        if nb is None:
            continue
        cb_date = d(pol[7]) + timedelta(days=3)
        CB.append([f"CB{len(CB) + 1:03d}", nb[0], pol[0], pol[4], iso(cb_date), rng.choice(REASONS), -nb[8]])
CB.sort(key=lambda c: (c[4], c[0]))
for i, c in enumerate(CB, start=1):
    c[0] = f"CB{i:03d}"

# ---------------------------------------------------------------- payments and the commission summary
PERIODS = ["2026-09", "2026-10", "2026-11"]


def period_of(s: str) -> str:
    return s[:7]


SUMMARY = []
for per in PERIODS:
    for a in AGENTS:
        gross = round(sum(t[8] for t in TX if t[2] == a[0] and period_of(t[5]) == per), 2)
        ded = round(sum(-c[6] for c in CB if c[3] == a[0] and period_of(c[4]) == per), 2)
        if gross == 0 and ded == 0:
            continue
        SUMMARY.append([a[0], per, gross, ded, round(gross - ded, 2)])

PAY_DATE = {"2026-09": "2026-10-05", "2026-10": "2026-11-05", "2026-11": "2026-12-05"}
PAYMENTS = []
for agent, per, gross, ded, net in SUMMARY:
    PAYMENTS.append(
        [f"PAY-{per}-{agent[-3:]}", agent, per, PAY_DATE[per], gross, ded, net, "PAID",
         rng.choice(["ACH", "ACH", "ACH", "Check", None])]
    )
# planted reconciliation stories
def _pay(agent, per):
    return next(p for p in PAYMENTS if p[1] == agent and p[2] == per)

if any(p[1] == "AGT003" and p[2] == "2026-10" for p in PAYMENTS):
    p = _pay("AGT003", "2026-10")
    p[6] = round(p[6] + 120.0, 2)            # overpaid by 120
if any(p[1] == "AGT009" and p[2] == "2026-11" for p in PAYMENTS):
    p = _pay("AGT009", "2026-11")
    p[6] = round(p[6] - 45.5, 2)             # underpaid
PAYMENTS = [p for p in PAYMENTS if not (p[1] == "AGT011" and p[2] == "2026-11")]   # calculated but never paid
PAYMENTS.append(["PAY-2026-11-006", "AGT006", "2026-11", "2026-12-05", 310.0, 0.0, 310.0, "PAID", "Check"])  # paid, nothing calculated
_pay("AGT001", "2026-11")[7] = "HELD"
_pay("AGT005", "2026-11")[7] = "PENDING"
_pay("AGT004", "2026-09")[7] = "REVERSED"
PAYMENTS.sort(key=lambda p: (p[2], p[1]))

# raw payment feed: several versions per payment_id (finance re-sends a payment whenever it changes)
RAW = []
ids11 = [p for p in PAYMENTS if p[2] == "2026-11"]
t0 = datetime(2026, 12, 1, 9, 0)
for i, p in enumerate(ids11):
    pid, agent, per, _, _, _, net, status, _ = p
    base = t0 + timedelta(hours=i)
    if i % 3 == 0:
        RAW.append([pid, agent, per, net, "PENDING", base.isoformat(sep=" "), "payments_2026-12-01.csv"])
        RAW.append([pid, agent, per, net, status if status != "PENDING" else "PAID", (base + timedelta(days=1)).isoformat(sep=" "), "payments_2026-12-02.csv"])
    elif i % 3 == 1:
        RAW.append([pid, agent, per, round(net + 25.0, 2), "HELD", base.isoformat(sep=" "), "payments_2026-12-01.csv"])
        RAW.append([pid, agent, per, net, "PAID", (base + timedelta(days=2)).isoformat(sep=" "), "payments_2026-12-03.csv"])
    else:
        RAW.append([pid, agent, per, net, status, base.isoformat(sep=" "), "payments_2026-12-02.csv"])
# one tie on updated_at: only the file name tells which is newer (the contract's tie-break rule)
tie_ts = (t0 + timedelta(days=4)).isoformat(sep=" ")
RAW.append(["PAY-2026-11-004", "AGT004", "2026-11", 100.0, "PAID", tie_ts, "payments_2026-12-04.csv"])
RAW.append(["PAY-2026-11-004", "AGT004", "2026-11", 140.0, "PAID", tie_ts, "payments_2026-12-05.csv"])
RAW.sort(key=lambda r: (r[0], r[5], r[6]))

# ---------------------------------------------------------------- activity days (gaps and islands)
ACTIVITY = []
runs = {
    "AGT001": ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-09", "2026-11-10", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15", "2026-11-16", "2026-11-24", "2026-11-25"],
    "AGT002": ["2026-11-02", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-18", "2026-11-19"],
    "AGT003": ["2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07", "2026-11-08", "2026-11-09", "2026-11-17", "2026-11-18", "2026-11-26"],
    "AGT007": ["2026-11-02", "2026-11-03", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27"],
}
for agent, days in runs.items():
    for day in days:
        ACTIVITY.append([agent, day])

# ---------------------------------------------------------------- payment gateway events (at-least-once)
EVENTS = []
_e = 0
pols = [p for p in POLICIES if p[9] in ("Active", "Cancelled") and p[5] < "2026-11-01"][:14]
base = datetime(2026, 11, 1, 6, 0)


def add_event(kind, pol, when, amount, reason=None, ref=True, dup=False):
    global _e
    _e += 1
    EVENTS.append([f"E{_e:04d}", kind, when.isoformat(sep=" "), f"GW-{900 + _e}" if ref else None, pol[0], "2026-11", amount, "USD", reason])
    if dup:
        EVENTS.append(list(EVENTS[-1]))


for i, pol in enumerate(pols):
    monthly = round(pol[8] / 12, 2)
    when = base + timedelta(days=i * 2, hours=rng.randint(0, 9))
    if i % 5 == 3:
        add_event("FAILED", pol, when, monthly, "insufficient_funds")
        add_event("CHARGED", pol, when + timedelta(days=2, hours=1), monthly)
    elif i % 7 == 6:
        add_event("FAILED", pol, when, monthly, "card_expired")      # never recovered
    else:
        add_event("CHARGED", pol, when, monthly, dup=(i % 4 == 0))
    if i % 6 == 5:
        add_event("REFUNDED", pol, when + timedelta(days=9), monthly)
EVENTS.sort(key=lambda e: (e[2], e[0]))

# ---------------------------------------------------------------- fx rates
FX = []
base_rates = {"ILS": 3.62, "EUR": 0.93}
day = d("2026-11-02")
walk = {"ILS": 0.0, "EUR": 0.0}
while day <= d("2026-11-20"):
    for q, r0 in base_rates.items():
        walk[q] += rng.uniform(-0.012, 0.012) * r0
        rate = round(r0 + walk[q], 4)
        if day.weekday() < 5:
            FX.append([iso(day), "USD", q, rate, "ecb", iso(day)])
            if not (day == d("2026-11-11")):     # treasury misses one day
                pub = day + timedelta(days=1) if day.weekday() == 4 else day
                FX.append([iso(day), "USD", q, round(rate + rng.uniform(-0.002, 0.002), 4), "treasury", iso(pub)])
    day += timedelta(days=1)
FX.sort(key=lambda r: (r[0], r[2], r[4]))

# ---------------------------------------------------------------- write
AGENT_COLS = [
    ("agent_id", "TEXT"), ("first_name", "TEXT"), ("last_name", "TEXT"), ("email", "TEXT"), ("hire_date", "DATE"),
    ("termination_date", "DATE"), ("agent_status", "TEXT"), ("license_state", "TEXT"), ("agency_id", "TEXT"), ("upline_agent_id", "TEXT"),
]
T = {
    "agencies": ([("agency_id", "TEXT"), ("agency_name", "TEXT"), ("agency_type", "TEXT"), ("region", "TEXT")], [list(a) for a in AGENCIES]),
    "agents": (AGENT_COLS, [list(a) for a in AGENTS]),
    "products": ([("product_id", "TEXT"), ("product_name", "TEXT"), ("line_of_business", "TEXT"), ("base_commission_rate", "REAL"), ("premium_low", "REAL"), ("premium_high", "REAL")], [[p[0], p[1], p[2], p[3], float(p[4]), float(p[5])] for p in PRODUCTS]),
    "policies": ([("policy_id", "TEXT"), ("policy_number", "TEXT"), ("customer_id", "TEXT"), ("product_id", "TEXT"), ("agent_id", "TEXT"), ("issue_date", "DATE"), ("policy_start_date", "DATE"), ("cancel_date", "DATE"), ("annual_premium", "REAL"), ("policy_status", "TEXT")], POLICIES),
    "commission_transactions": ([("transaction_id", "TEXT"), ("policy_id", "TEXT"), ("agent_id", "TEXT"), ("product_id", "TEXT"), ("transaction_type", "TEXT"), ("transaction_date", "DATE"), ("premium_amount", "REAL"), ("commission_rate", "REAL"), ("commission_amount", "REAL")], TX),
    "chargebacks": ([("chargeback_id", "TEXT"), ("original_transaction_id", "TEXT"), ("policy_id", "TEXT"), ("agent_id", "TEXT"), ("chargeback_date", "DATE"), ("chargeback_reason", "TEXT"), ("chargeback_amount", "REAL")], CB),
    "agent_tier_history": ([("agent_id", "TEXT"), ("tier", "TEXT"), ("effective_start_date", "DATE"), ("effective_end_date", "DATE"), ("is_current", "BOOLEAN")], tier_rows()),
    "commission_plans": ([("plan_id", "TEXT"), ("product_id", "TEXT"), ("agent_tier", "TEXT"), ("transaction_type", "TEXT"), ("commission_rate", "REAL"), ("effective_start_date", "DATE"), ("effective_end_date", "DATE")], PLANS),
    "payments": ([("payment_id", "TEXT"), ("agent_id", "TEXT"), ("pay_period", "TEXT"), ("payment_date", "DATE"), ("gross_commission", "REAL"), ("chargeback_deductions", "REAL"), ("net_payment_amount", "REAL"), ("payment_status", "TEXT"), ("payment_method", "TEXT")], PAYMENTS),
    "payments_raw": ([("payment_id", "TEXT"), ("agent_id", "TEXT"), ("pay_period", "TEXT"), ("net_payment_amount", "REAL"), ("payment_status", "TEXT"), ("updated_at", "TIMESTAMP"), ("source_file", "TEXT")], RAW),
    "agent_commission_summary": ([("agent_id", "TEXT"), ("pay_period", "TEXT"), ("gross_commission", "REAL"), ("chargeback_deductions", "REAL"), ("net_commission", "REAL")], SUMMARY),
    "agent_activity_days": ([("agent_id", "TEXT"), ("activity_date", "DATE")], ACTIVITY),
    "payment_events": ([("event_id", "TEXT"), ("event_type", "TEXT"), ("occurred_at", "TIMESTAMP"), ("gateway_reference", "TEXT"), ("policy_id", "TEXT"), ("billing_period", "TEXT"), ("amount", "REAL"), ("currency", "TEXT"), ("failure_reason", "TEXT")], EVENTS),
    "fx_rates": ([("rate_date", "DATE"), ("base_currency", "TEXT"), ("quote_currency", "TEXT"), ("rate", "REAL"), ("provider", "TEXT"), ("published_date", "DATE")], FX),
}

DATASETS = {
    "agents": ("סוכנים וסוכנויות: מי עובד אצלנו, באיזה סוכנות, ומי הסוכן הממונה עליו", ["agencies", "agents"]),
    "policies": ("פוליסות שנמכרו: מוצרים, סוכנים ופוליסות, כולל פוליסות שבוטלו", ["agents", "products", "policies"]),
    "commissions": ("עמלות: פוליסות, עסקאות עמלה (חדש, חידוש, אוברייד) ו-chargebacks", ["agents", "products", "policies", "commission_transactions", "chargebacks"]),
    "payments": ("תשלומי עמלות: מה שהכספים שילמו, וגם היסטוריית הגרסאות הגולמית של התשלומים", ["agents", "payments", "payments_raw"]),
    "agent_history": ("היסטוריית דרגות ותוכניות עמלה לפי תאריך (SCD2)", ["agents", "agent_tier_history", "commission_plans", "commission_transactions"]),
    "events": ("אירועי גבייה מהשער ופעילות יומית של סוכנים", ["policies", "payment_events", "agent_activity_days"]),
    "fx": ("שערי מטבע יומיים משני ספקים", ["fx_rates"]),
    "recon": ("התאמה בין מה שחושב לבין מה ששולם", ["agents", "agent_commission_summary", "payments"]),
}


def yaml_scalar(v):
    return json.dumps(v, ensure_ascii=False)


def write(name: str, title: str, tables: list[str]) -> None:
    lines = [f"# Generated by generate_datasets.py. Do not edit by hand; change the script and run it again.", f"name: {name}", f"title_he: {yaml_scalar(title)}", "tables:"]
    for t in tables:
        cols, rows = T[t]
        lines.append(f"  {t}:")
        lines.append("    columns:")
        for c, ty in cols:
            lines.append(f"      - {{name: {c}, type: {ty}}}")
        lines.append("    rows:")
        for r in rows:
            lines.append("      - " + json.dumps(r, ensure_ascii=False))
    (OUT / f"{name}.yaml").write_text("\n".join(lines) + "\n", encoding="utf8")


if __name__ == "__main__":
    for name, (title, tables) in DATASETS.items():
        write(name, title, tables)
    print({k: len(v[1]) for k, v in T.items()})
