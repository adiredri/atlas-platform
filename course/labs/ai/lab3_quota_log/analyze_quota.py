"""Lab 3 helper: turn a week of usage notes into a personal usage policy.

Input is a CSV you fill after every work session (see reference/quota_log.csv):

    date,task_type,model,effort,minutes,usage_pct,prs_merged,abandoned,restarts

`usage_pct` is the share of your plan's usage window that the session consumed, as shown by the
usage screen of your tool (in Claude Code, the /usage command). The sample file is invented, so
its numbers say nothing about your own work or about any plan.
"""

from __future__ import annotations

import csv
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path


@dataclass
class Row:
    date: str
    task_type: str
    model: str
    effort: str
    minutes: float
    usage_pct: float
    prs_merged: int
    abandoned: int
    restarts: int


def load(path: Path) -> list[Row]:
    with path.open(newline="", encoding="utf-8") as fh:
        return [
            Row(
                r["date"], r["task_type"], r["model"], r["effort"], float(r["minutes"]),
                float(r["usage_pct"]), int(r["prs_merged"]), int(r["abandoned"]), int(r["restarts"]),
            )
            for r in csv.DictReader(fh)
        ]


def by_task(rows: list[Row]) -> dict[str, dict[str, float]]:
    """Per task type: total usage, share of all usage, merged PRs and usage per merged PR."""
    total = sum(r.usage_pct for r in rows) or 1.0
    acc: dict[str, dict[str, float]] = defaultdict(
        lambda: {"usage_pct": 0.0, "prs_merged": 0, "abandoned": 0, "restarts": 0}
    )
    for r in rows:
        a = acc[r.task_type]
        a["usage_pct"] += r.usage_pct
        a["prs_merged"] += r.prs_merged
        a["abandoned"] += r.abandoned
        a["restarts"] += r.restarts
    for a in acc.values():
        a["share"] = round(a["usage_pct"] / total, 3)
        a["usage_per_merged_pr"] = (
            round(a["usage_pct"] / a["prs_merged"], 2) if a["prs_merged"] else float("inf")
        )
    return dict(acc)


def cost_per_merged_pr(rows: list[Row]) -> float:
    """The one number that compares weeks: usage consumed per PR that actually merged."""
    merged = sum(r.prs_merged for r in rows)
    return round(sum(r.usage_pct for r in rows) / merged, 2) if merged else float("inf")


def top_consumers(rows: list[Row], n: int = 3) -> list[str]:
    ranked = sorted(by_task(rows).items(), key=lambda kv: kv[1]["usage_pct"], reverse=True)
    return [name for name, _ in ranked[:n]]


# Work that is not supposed to end in a PR: judging it by merged PRs would be unfair.
NO_PR_BY_DESIGN = {"planning", "review"}


def findings(rows: list[Row]) -> list[str]:
    """Rule-based hints. They are a starting point for the policy, not a verdict."""
    out: list[str] = []
    for name, a in by_task(rows).items():
        if name not in NO_PR_BY_DESIGN and a["prs_merged"] == 0 and a["usage_pct"] >= 8:
            out.append(f"{name}: {a['usage_pct']:.0f}% of usage and no merged PR")
        if a["restarts"] >= 2:
            out.append(f"{name}: {int(a['restarts'])} restarts, so the brief or the check is weak")
    heavy = [r for r in rows if r.effort == "max" and r.prs_merged == 0]
    if heavy:
        out.append(f"{len(heavy)} session(s) at max effort ended without a merged PR")
    return out


REQUIRED_POLICY_KEYS = ("routing", "stop_rules", "weekly_cap", "review")


def check_policy(policy: dict) -> list[str]:
    """A usable policy answers: which model and effort per task, when to stop, how much, who reviews."""
    problems = [f"policy is missing {k}" for k in REQUIRED_POLICY_KEYS if k not in policy]
    for task, route in (policy.get("routing") or {}).items():
        if not {"model", "effort"} <= set(route):
            problems.append(f"routing.{task} needs model and effort")
    if len(policy.get("stop_rules") or []) < 2:
        problems.append("stop_rules needs at least two rules (for example max retries, max turns)")
    cap = policy.get("weekly_cap") or {}
    if not isinstance(cap.get("usage_pct"), (int, float)) or not 0 < cap["usage_pct"] <= 100:
        problems.append("weekly_cap.usage_pct must be a number between 0 and 100")
    return problems
