"""The org map, templates and English data: valid as committed, and each rule fails on a seeded mistake."""

from __future__ import annotations

import shutil

import pytest
import yaml

from tools.course_ci.cli import validate
from tools.course_ci.common import REPO_ROOT

from .conftest import Sandbox


@pytest.fixture
def org(tmp_path) -> Sandbox:
    """A copy of the real course/ (without the golden examples), so every org reference resolves."""
    dst = tmp_path / "course_copy"
    shutil.copytree(REPO_ROOT / "course", dst, ignore=shutil.ignore_patterns("examples"))
    return Sandbox(dst)


def test_committed_org_content_is_valid():
    c, _ = validate(REPO_ROOT / "course", ["org", "bidi", "schema"])
    assert [str(f) for f in c.findings if f.severity == "error"] == []
    assert len(c.org_roles) >= 40 and len(c.org_meetings) >= 14 and len(c.org_documents) >= 14
    assert c.org_people is not None and len(c.org_people.data) >= len(c.org_roles)


def _people(box: Sandbox):
    return yaml.safe_load(box.read("org/people.yaml"))


def _save(box: Sandbox, people) -> None:
    box.write(
        "org/people.yaml", yaml.safe_dump(people, allow_unicode=True, sort_keys=False, width=1000)
    )


def test_people_need_exactly_one_top_person(org):
    people = _people(org)
    people[1]["reports_to"] = None
    _save(org, people)
    assert any("exactly one top person" in e for e in org.errors("org"))


def test_people_reporting_line_cannot_have_a_cycle(org):
    people = _people(org)
    ceo = next(p for p in people if p["role"] == "ceo")
    ceo["reports_to"] = people[1]["id"]  # the CEO now reports to their own report
    people[1]["reports_to"] = ceo["id"]
    _save(org, people)
    errors = org.errors("org")
    assert any("cycle" in e or "exactly one top person" in e for e in errors)


def test_every_role_needs_a_person(org):
    people = [p for p in _people(org) if p["role"] != "data-steward"]
    _save(org, people)
    assert any("data-steward" in e and "no person" in e for e in org.errors("org"))


def test_the_learner_is_the_ceo(org):
    people = _people(org)
    for p in people:
        p.pop("learner", None)
    _save(org, people)
    assert any("learner" in e for e in org.errors("org"))


def test_portrait_file_must_exist(org):
    people = _people(org)
    people[1]["portrait"] = "nobody.webp"
    _save(org, people)
    assert any("nobody.webp" in e for e in org.errors("org"))


def test_role_works_with_must_name_a_role(org):
    org.mutate("org/roles/ceo.yaml", lambda d: d["works_with"].append("no-such-role"))
    assert any("no-such-role" in e for e in org.errors("org"))


def test_document_template_must_exist(org):
    org.mutate("org/documents/runbook.yaml", lambda d: d.update(template="no-such-template"))
    assert any("no-such-template" in e for e in org.errors("org"))


def test_template_must_not_glue_latin_to_hebrew(org):
    org.write("templates/raci.md", org.read("templates/raci.md") + "\nהSLA נקבע בפגישה.\n")
    assert [f for f in org.run(["bidi", "org"]) if f.severity == "error"]


def test_english_phrase_must_not_contain_hebrew(org):
    path = "modules/m44/m44-l1.md"
    text = org.read(path)
    front = text.split("---")[1]
    doc = yaml.safe_load(front)
    doc["english"][0]["phrase"] = "שלום"
    org.write(
        path,
        "---\n"
        + yaml.safe_dump(doc, allow_unicode=True, sort_keys=False, width=1000)
        + "---"
        + text.split("---", 2)[2],
    )
    assert any("english" in e for e in org.errors("schema"))


def test_level_check_needs_ten_questions(org):
    org.mutate("english/level-check.yaml", lambda d: d.update(questions=d["questions"][:5]))
    assert any("at least 10" in e for e in org.errors("org"))


def test_scenario_needs_all_three_levels(org):
    org.mutate("english/scenarios.yaml", lambda d: d["items"][0]["levels"].pop("advanced"))
    assert any("levels must be" in e for e in org.errors("org"))


def test_build_writes_org_templates_and_english_areas(tmp_path):
    import json

    from tools.course_ci.build_content import build
    from tools.course_ci.common import Content

    c = Content(REPO_ROOT / "course")
    c.load()
    out = tmp_path / "content"
    manifest = build(c, out, sha="0" * 40)
    for area in ("org", "templates", "english"):
        assert manifest["areas"][area]["count"] > 0
        for f in manifest["areas"][area]["files"]:
            assert f["bytes"] <= 100_000
    lookup = manifest["areas"]["org"]["lookup"]
    assert "person:adir" in lookup and "role:ceo" in lookup and "journey" in lookup
    chunk = json.loads((out / lookup["person:adir"]).read_text(encoding="utf8"))
    adir = next(i for i in chunk["items"] if i["id"] == "person:adir")
    assert adir["slug"] == "adir" and adir["learner"] is True
