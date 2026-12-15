"""The interview room and role tracks: the real content passes, and each rule fails on a seeded mistake."""

from __future__ import annotations

import json
import shutil
from pathlib import Path

import pytest

from tools.course_ci.build_content import build
from tools.course_ci.cli import load_content, validate
from tools.course_ci.common import REPO_ROOT

from .conftest import Sandbox

REAL = REPO_ROOT / "course"


@pytest.fixture
def box(tmp_path: Path) -> Sandbox:
    """A copy of the real roles + interview content with the real glossary, so references resolve."""
    dst = tmp_path / "course_copy"
    for part in ("roles", "interview", "glossary"):
        shutil.copytree(REAL / part, dst / part)
    return Sandbox(dst)


def test_real_interview_content_passes():
    c, _ = validate(REAL, only=["interview", "bidi"])
    assert [str(f) for f in c.findings if f.severity == "error"] == []
    assert len(c.questions) >= 55
    assert c.roles_doc is not None and c.rounds_doc is not None and c.stories_doc is not None


def test_every_round_has_questions_and_every_role_a_depth():
    c = load_content(REAL)
    rounds = {r["id"] for r in c.rounds_doc.data}
    used = {q.data["round"] for q in c.questions.values()}
    assert rounds == used
    roles = {r["id"] for r in c.roles_doc.data["roles"]}
    for r in c.rounds_doc.data:
        assert set(r["depth"]) == roles


def test_unknown_skill_term_and_adr_are_rejected(box):
    box.replace("interview/questions/sql.yaml", "skills: [sql]\n  terms: [window-function", "skills: [no-such-skill]\n  terms: [window-function")
    box.replace("interview/questions/python.yaml", "terms: [pandas,", "terms: [not-a-term, pandas,")
    box.replace("interview/questions/pipeline.yaml", 'adr: ["0006"]', 'adr: ["9999"]')
    errs = box.errors("interview")
    assert any("unknown skill 'no-such-skill'" in e for e in errs)
    assert any("unknown term 'not-a-term'" in e for e in errs)
    assert any("adr 9999" in e for e in errs)


def test_code_ref_must_resolve(box):
    box.replace("interview/questions/modeling.yaml", "symbol: scd2_merge", "symbol: scd2_merge_that_does_not_exist")
    assert any("scd2_merge_that_does_not_exist" in e for e in box.errors("interview"))


def test_question_file_must_match_its_round(box):
    box.replace("interview/questions/spark.yaml", "round: spark\n  level: 3\n  q: \"מה זה shuffle", "round: sql\n  level: 3\n  q: \"מה זה shuffle")
    assert any("must equal the file name" in e for e in box.errors("interview"))


def test_duplicate_question_id_is_rejected(box):
    box.replace("interview/questions/spark.yaml", "id: iq-spark-02", "id: iq-spark-01")
    assert any("duplicate interview question id" in f.message for f in box.run(["interview"]) if f.check == "load")


def test_rubric_size_is_enforced(box):
    box.mutate("interview/questions/cloud.yaml", lambda d: d[0].update(rubric=["אחד", "שניים"]))
    assert any("rubric" in e for e in box.errors("interview"))


def test_role_without_weight_for_a_module_is_rejected(box):
    def drop(doc):
        del doc["roles"][0]["modules"]["m05"]

    box.mutate("roles/roles.yaml", drop)
    assert any("role bi_de has no weight for module m05" in e for e in box.errors("interview"))


def test_round_needs_a_depth_for_every_role(box):
    def drop(doc):
        del doc[0]["depth"]["head"]

    box.mutate("interview/rounds.yaml", drop)
    assert any("no depth for role head" in e for e in box.errors("interview"))


def test_latin_glued_to_hebrew_is_a_bidi_error(box):
    box.replace("interview/questions/spark.yaml", "מה זה shuffle, למה", "מה זהshuffle, למה")
    assert any("glued" in e for e in box.errors("bidi", ["bidi"]))


def test_build_writes_the_three_areas(tmp_path):
    c = load_content(REAL)
    out = tmp_path / "out"
    manifest = build(c, out, sha="deadbeef")
    for area in ("interview", "interview-meta", "roles"):
        assert manifest["areas"][area]["files"], area
    roles = json.loads((out / manifest["areas"]["roles"]["files"][0]["name"]).read_text(encoding="utf8"))["items"][0]
    assert {r["id"] for r in roles["roles"]} >= {"bi_de", "engineer", "ai_architect"}
    meta = json.loads((out / manifest["areas"]["interview-meta"]["files"][0]["name"]).read_text(encoding="utf8"))["items"]
    assert {m["id"] for m in meta} == {"rounds", "stories"}
    q = json.loads((out / manifest["areas"]["interview"]["files"][0]["name"]).read_text(encoding="utf8"))["items"]
    assert any(i.get("code_refs") and "line" in i["code_refs"][0] for i in q)
