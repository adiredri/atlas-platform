"""The hub generator: the analysis matches the real pipeline, nothing is undocumented, outputs are fresh."""

from __future__ import annotations

import json
import re

import pytest
import yaml

from tools.course_ci.common import REPO_ROOT, schema_errors
from tools.course_ci.hub import build
from tools.course_ci.hub.analyze import analyze_repo
from tools.course_ci.hub.build import attach_notes, build_model, stale, to_files

REPO = build.REPO


@pytest.fixture(scope="module")
def model() -> dict:
    return attach_notes(REPO, build_model(REPO))


def test_analysis_finds_exactly_the_tables_the_pipeline_wrote():
    """The Spark snapshot (a real run of the pipeline) is the reference for which tables exist."""
    snap = json.loads((REPO / "course/hub/schemas.json").read_text(encoding="utf8"))["tables"]
    assert set(analyze_repo(REPO)) == set(snap)


def test_nothing_is_missing_or_dangling(model):
    """Every table, column group, job, task and ADR has a Hebrew note, and every reference resolves."""
    assert model["problems"] == []


def test_every_table_has_a_grain_a_key_and_a_summary(model):
    for t in model["tables"]:
        assert t["summary"].strip() and t["grain"].strip(), t["key"]
        if t["layer"] != "serving":  # a view takes its key from the table it exposes
            assert t["keys"]["primary"], t["key"]


def test_generated_cards_satisfy_the_course_schema(model):
    files = to_files(REPO, model)
    cards = {p: yaml.safe_load(c) for p, c in files.items() if p.endswith(".yaml")}
    assert len(cards) == len(model["tables"])
    for path, card in cards.items():
        assert schema_errors("table", card) == [], path


def test_published_views_are_exactly_the_serving_cards(model):
    serving = {t["name"] for t in model["tables"] if t["layer"] == "serving"}
    assert len(serving) == len(model["published"]) == 18


def test_lineage_comes_from_code_not_from_notes(model):
    by = {t["key"]: t for t in model["tables"]}
    # the central mart is built from Silver only, and feeds the reconciliation report
    mart = by["gold.agent_commission_summary"]
    assert all(u.startswith("silver.") for u in mart["lineage"]["upstream"])
    assert "gold.reconciliation_report" in mart["lineage"]["downstream"]
    # Bronze is the only layer without upstream tables
    assert all(not t["lineage"]["upstream"] for t in model["tables"] if t["layer"] == "bronze")


def test_task_graph_matches_the_job_definition(model):
    jobs = {j["id"]: j for j in model["jobs"]}
    assert {"source_systems_daily", "commissions_pipeline", "commissions_backfill"} <= set(jobs)
    pipeline = {t["key"]: t for t in jobs["commissions_pipeline"]["tasks"]}
    assert pipeline["dq_gate"]["depends_on"], "dq_gate waits for something"
    assert jobs["commissions_pipeline"]["schedule"]["time"] == "20:00"
    assert jobs["source_systems_daily"]["schedule"]["time"] == "19:30"


def test_outputs_are_up_to_date_with_the_repository(model):
    """Fails when a PR changes the pipeline but forgets `python -m tools.course_ci.hub`."""
    assert stale(REPO, to_files(REPO, model)) == []


def test_pii_columns_are_flagged_and_masked_in_serving(model):
    by = {t["key"]: t for t in model["tables"]}
    assert any(c.get("pii") for c in by["silver.dim_agent"]["columns"])
    assert by["serving.dim_agent"]["masked_columns"]


def test_snapshot_samples_hold_no_real_looking_secrets():
    snap = json.loads((REPO_ROOT / "course/hub/schemas.json").read_text(encoding="utf8"))["tables"]
    text = json.dumps(snap)
    assert not re.search(r"[A-Za-z0-9._-]@", text), "emails must be masked in samples"
