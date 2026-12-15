"""Lab 4 check: a design case that is complete, costed, evaluable and presentable in English.

    python -m pytest course/labs/ai/lab4_design_case/test_lab4.py -q

Point ATLAS_LAB4_DIR at the folder with your own design.yaml, presentation_en.md, and (if you
build a retriever) policy_corpus.yaml and golden.yaml.
"""

from __future__ import annotations

import math
import os
import re
import sys
from pathlib import Path

import yaml

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import retrieval_eval as re_  # noqa: E402

TARGET = Path(os.environ.get("ATLAS_LAB4_DIR") or HERE / "reference").resolve()


def _yaml(name: str):
    return yaml.safe_load((TARGET / name).read_text(encoding="utf-8"))


# ---- the retrieval harness -----------------------------------------------------------------


def _retriever():
    chunks = [re_.Chunk(c["id"], c["title"], c["text"]) for c in _yaml("policy_corpus.yaml")]
    return re_.TfIdfRetriever(chunks)


def test_metrics_on_tiny_cases():
    assert re_.recall_at_k(["a", "b", "c"], {"c"}, 3) == 1.0
    assert re_.recall_at_k(["a", "b", "c"], {"c"}, 2) == 0.0
    assert re_.reciprocal_rank(["a", "b", "c"], {"b"}) == 0.5
    assert re_.reciprocal_rank(["a"], {"z"}) == 0.0


def test_evaluate_rejects_an_empty_golden_set():
    try:
        re_.evaluate(lambda q, k: [], [])
    except ValueError:
        return
    raise AssertionError("an empty golden set must not produce a score")


def test_the_baseline_retriever_clears_a_low_bar_and_the_gate_would_stop_a_bad_one():
    golden = _yaml("golden.yaml")
    good = re_.evaluate(_retriever(), golden, k=3)
    assert good["recall@3"] >= 0.75, good
    bad = re_.evaluate(lambda q, k: ["P-012", "P-009", "P-010"], golden, k=3)
    assert bad["recall@3"] < good["recall@3"]


def test_uncited_or_unretrieved_citations_are_caught():
    assert re_.unsupported_citations(["P-001", "P-999"], ["P-001", "P-002"]) == ["P-999"]


# ---- the design document -------------------------------------------------------------------

SECTIONS = [
    "problem", "users", "non_goals", "data", "architecture", "evaluation", "cost_model",
    "risks", "human_oversight", "rollout", "success_measures",
]


def test_design_has_every_section():
    design = _yaml("design.yaml")
    missing = [s for s in SECTIONS if not design.get(s)]
    assert not missing, f"missing sections: {missing}"


def test_design_states_what_the_data_engineer_provides():
    data = _yaml("design.yaml")["data"]
    assert len(data.get("data_engineer_must_provide", [])) >= 2


def test_evaluation_has_numeric_release_gate_and_a_regression_rule():
    ev = _yaml("design.yaml")["evaluation"]
    assert ev["golden_set_size"] >= 50
    gate = ev["release_gate"]
    assert gate and all(isinstance(v, (int, float)) and 0 < v <= 1 for v in gate.values())
    assert set(gate) <= {m.lower() for m in ev["metrics"]}, "gate metrics must be measured"
    assert ev["regression_rule"].strip()


def test_cost_model_adds_up_and_is_honest_about_prices():
    c = _yaml("design.yaml")["cost_model"]
    expected = c["requests_per_month"] * (
        c["input_tokens_per_request"] * c["price_input_per_million_tokens"]
        + c["output_tokens_per_request"] * c["price_output_per_million_tokens"]
    ) / 1_000_000
    assert math.isclose(c["monthly_cost"], expected, rel_tol=0.01), (c["monthly_cost"], expected)
    assert c.get("illustrative") is True or c.get("price_checked_on"), (
        "mark prices illustrative, or write the date you checked the price page"
    )


def test_risks_have_a_mitigation_and_an_owner_and_cover_injection_and_access():
    risks = _yaml("design.yaml")["risks"]
    assert len(risks) >= 4
    for r in risks:
        assert r["mitigation"].strip() and r["owner"].strip(), r
    text = " ".join(r["risk"].lower() for r in risks)
    assert "injection" in text and ("access" in text or "may not read" in text or "see a" in text)


def test_rollout_starts_without_exposing_users():
    first = _yaml("design.yaml")["rollout"][0]["stage"].lower()
    assert "shadow" in first or "pilot" in first or "internal" in first


# ---- the English presentation --------------------------------------------------------------


def test_english_presentation_is_short_and_has_the_decision():
    text = (TARGET / "presentation_en.md").read_text(encoding="utf-8")
    words = re.findall(r"[A-Za-z0-9'%.-]+", text)
    assert 120 <= len(words) <= 330, f"{len(words)} words: aim for a five minute talk"
    for heading in ("Problem", "Solution", "Risks", "Cost", "Decision"):
        assert re.search(rf"(?im)^#+\s*.*{heading}", text), f"missing a {heading} heading"
    assert not re.search(r"[֐-׿]", text), "the presentation is in English only"
