"""Point-in-time features and labels for chargeback risk (lab 16 reference solution).

Rule that matters most: a feature for cutoff month M may only use rows with month <= M.
Labels look forward from M, features never do.
"""

from __future__ import annotations

import csv
from collections import defaultdict
from pathlib import Path

HIGH_RISK_THRESHOLD = 0.25  # the same business rule as aggregations/chargeback_exposure.py
HORIZON = 3  # months ahead the label looks at


def load(path: Path) -> list[dict]:
    with Path(path).open(newline="") as f:
        return [
            {
                "agent_id": r["agent_id"],
                "month": r["month"],
                "nb": float(r["new_business_commission"]),
                "cb": float(r["chargeback_amount"]),
            }
            for r in csv.DictReader(f)
        ]


def month_index(month: str) -> int:
    year, mon = month.split("-")
    return int(year) * 12 + int(mon) - 1


def months_sorted(rows: list[dict]) -> list[str]:
    return sorted({r["month"] for r in rows}, key=month_index)


def _window(rows: list[dict], lo: int, hi: int) -> dict[str, tuple[float, float]]:
    """agent -> (sum new business, sum chargebacks) for months with lo <= index <= hi."""
    acc: dict[str, list[float]] = defaultdict(lambda: [0.0, 0.0])
    for r in rows:
        if lo <= month_index(r["month"]) <= hi:
            acc[r["agent_id"]][0] += r["nb"]
            acc[r["agent_id"]][1] += r["cb"]
    return {a: (v[0], v[1]) for a, v in acc.items()}


def build_features(rows: list[dict], cutoff: str) -> dict[str, dict[str, float]]:
    """Features known at the END of `cutoff`. Rows after the cutoff are ignored."""
    m = month_index(cutoff)
    visible = [r for r in rows if month_index(r["month"]) <= m]  # the leakage guard
    last3 = _window(visible, m - 2, m)
    prev3 = _window(visible, m - 5, m - 3)
    out = {}
    for agent, (nb, cb) in last3.items():
        if nb <= 0:
            continue
        p_nb, p_cb = prev3.get(agent, (0.0, 0.0))
        out[agent] = {
            "rate_3m": cb / nb,
            "rate_prev3": (p_cb / p_nb) if p_nb > 0 else 0.0,
            "growth_3m": (nb / p_nb - 1.0) if p_nb > 0 else 0.0,
        }
    return out


def build_labels(rows: list[dict], cutoff: str, horizon: int = HORIZON) -> dict[str, int]:
    """1 if the agent's chargeback rate over the NEXT `horizon` months exceeds the threshold."""
    m = month_index(cutoff)
    future = _window(rows, m + 1, m + horizon)
    return {a: int(nb > 0 and cb / nb > HIGH_RISK_THRESHOLD) for a, (nb, cb) in future.items()}


def time_split(
    months: list[str], n_test: int, horizon: int = HORIZON
) -> tuple[list[str], list[str]]:
    """Cutoffs for train and test. The last `n_test` usable cutoffs are test, and a purge gap of
    `horizon` months keeps train labels from looking into the test period."""
    usable = months[5 : len(months) - horizon]  # need 6 months of history and `horizon` ahead
    test = usable[-n_test:]
    first_test = month_index(test[0])
    train = [c for c in usable if month_index(c) + horizon < first_test]
    return train, test


def dataset(rows: list[dict], cutoffs: list[str]) -> tuple[list[dict], list[int]]:
    X, y = [], []
    for c in cutoffs:
        feats, labels = build_features(rows, c), build_labels(rows, c)
        for agent, f in feats.items():
            if agent in labels:
                X.append({**f, "agent_id": agent, "cutoff": c})
                y.append(labels[agent])
    return X, y
