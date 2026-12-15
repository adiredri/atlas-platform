"""Makes reference/agent_months.csv: a SYNTHETIC agent-by-month table shaped like the Gold marts.

Run once (the CSV is committed):  python make_data.py
Nothing here comes from real agents. 120 agents, 18 months. About one in six agents drifts into
high chargeback rates, which is the signal the lab asks you to predict early.
"""

from __future__ import annotations

import csv
import random
from pathlib import Path

MONTHS = [f"{2025 + (i // 12)}-{i % 12 + 1:02d}" for i in range(18)]  # 2025-01 .. 2026-06


def make(seed: int = 16) -> list[dict]:
    rng = random.Random(seed)
    rows = []
    for n in range(1, 121):
        agent = f"AG{n:03d}"
        risky = rng.random() < 1 / 6
        start = rng.randint(0, 5)  # first month with sales
        drift_from = rng.randint(5, 11)  # a risky agent starts drifting here
        base_rate = rng.uniform(0.03, 0.12)
        for i, month in enumerate(MONTHS):
            if i < start:
                continue
            new_business = round(rng.uniform(800, 3000), 2)
            rate = base_rate + rng.gauss(0, 0.02)
            if risky and i >= drift_from:
                rate += 0.06 * (i - drift_from + 1)
            rate = max(rate, 0.0)
            rows.append(
                {
                    "agent_id": agent,
                    "month": month,
                    "new_business_commission": new_business,
                    "chargeback_amount": round(new_business * rate, 2),
                }
            )
    return rows


if __name__ == "__main__":
    out = Path(__file__).parent / "reference" / "agent_months.csv"
    rows = make()
    with out.open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)
    print(f"{len(rows)} rows -> {out}")
