"""Lab 3 check: the usage analysis is right and the personal policy is complete.

    python -m pytest course/labs/ai/lab3_quota_log/test_lab3.py -q

Point ATLAS_LAB3_DIR at the folder with your own quota_log.csv and policy.yaml.
"""

from __future__ import annotations

import math
import os
import sys
from pathlib import Path

import yaml

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import analyze_quota as aq  # noqa: E402

TARGET = Path(os.environ.get("ATLAS_LAB3_DIR") or HERE / "reference").resolve()


def test_the_log_has_a_full_week_of_usable_rows():
    rows = aq.load(TARGET / "quota_log.csv")
    assert len({r.date for r in rows}) >= 5, "log at least five different days"
    assert all(r.usage_pct > 0 for r in rows)


def test_cost_per_merged_pr_on_the_reference_week():
    rows = aq.load(HERE / "reference" / "quota_log.csv")
    assert aq.cost_per_merged_pr(rows) == 10.5  # 168% of usage over 16 merged PRs


def test_shares_add_up_to_one():
    shares = [a["share"] for a in aq.by_task(aq.load(TARGET / "quota_log.csv")).values()]
    assert math.isclose(sum(shares), 1.0, abs_tol=0.01)


def test_top_consumers_and_findings_on_the_reference_week():
    rows = aq.load(HERE / "reference" / "quota_log.csv")
    assert aq.top_consumers(rows)[0] == "content-writing"
    found = " ".join(aq.findings(rows))
    assert "debugging" in found and "max effort" in found


def test_a_task_with_no_merged_pr_has_infinite_cost_not_a_crash():
    rows = [aq.Row("2026-12-08", "exploration", "opus", "high", 50, 10.0, 0, 1, 0)]
    assert aq.by_task(rows)["exploration"]["usage_per_merged_pr"] == float("inf")


def test_the_policy_is_complete():
    policy = yaml.safe_load((TARGET / "policy.yaml").read_text(encoding="utf-8"))
    assert aq.check_policy(policy) == []


def test_an_incomplete_policy_is_rejected():
    problems = aq.check_policy({"routing": {"planning": {"model": "opus"}}, "stop_rules": ["x"]})
    assert "routing.planning needs model and effort" in problems
    assert any("stop_rules" in p for p in problems)
    assert "policy is missing weekly_cap" in problems
