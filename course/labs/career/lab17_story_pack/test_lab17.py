"""Lab 17 check: a story pack where every claim is specific, honest and backed by a file that exists.

    python -m pytest course/labs/career/lab17_story_pack/test_lab17.py -q

Point ATLAS_LAB17_DIR at the folder that holds your own story_pack.yaml. The reference is about this repo;
yours may be about another project, in which case set ATLAS_LAB17_REPO to its root.
"""

from __future__ import annotations

import os
import re
from pathlib import Path

import yaml

HERE = Path(__file__).resolve().parent
TARGET = Path(os.environ.get("ATLAS_LAB17_DIR") or HERE / "reference").resolve()
REPO = Path(os.environ.get("ATLAS_LAB17_REPO") or HERE.parents[3]).resolve()
PACK = yaml.safe_load((TARGET / "story_pack.yaml").read_text(encoding="utf8"))

OVERCLAIMS = re.compile(
    r"\b(production|in prod|at scale|enterprise-grade|billions?)\b", re.IGNORECASE
)
FIRST_PERSON = re.compile(r"\b(I|my|we|our)\b")


def words(text: str) -> int:
    return len(text.split())


def test_the_pitch_fits_two_minutes_and_names_mechanisms():
    n = words(PACK["pitch"])
    assert 90 <= n <= 280, f"{n} words: about 2 minutes aloud is 90 to 280"
    assert (
        len(re.findall(r"idempoten|contract|quality|reconcil|ADR", PACK["pitch"], re.IGNORECASE))
        >= 3
    )


def test_every_cv_bullet_has_a_number_that_appears_in_the_text():
    assert 4 <= len(PACK["cv_bullets"]) <= 6
    for b in PACK["cv_bullets"]:
        assert b["metric"] in " ".join(b["text"].split()), f"metric not in text: {b['metric']}"
        assert re.search(r"\d", b["metric"]), f"a metric needs a number: {b['metric']}"


def test_cv_bullets_are_short_and_not_written_in_first_person():
    for b in PACK["cv_bullets"]:
        t = " ".join(b["text"].split())
        assert words(t) <= 40, f"too long ({words(t)} words): {t[:50]}"
        assert not FIRST_PERSON.search(t), f"a CV bullet starts with the verb, not 'I': {t[:50]}"


def test_every_claim_points_at_a_file_that_exists():
    claims = list(PACK["cv_bullets"]) + list(PACK["stories"])
    for c in claims:
        assert c["evidence"], "a claim without evidence is an opinion"
        for rel in c["evidence"]:
            assert (REPO / rel).exists(), f"evidence file not found: {rel}"


def test_a_claim_is_not_inflated_beyond_its_status():
    allowed = {"built", "tested", "studied"}
    for b in PACK["cv_bullets"]:
        assert b["status"] in allowed
        if b["status"] != "tested":
            assert not OVERCLAIMS.search(b["text"]), (
                f"overclaim for status {b['status']}: {b['text'][:50]}"
            )


def test_each_star_story_has_all_four_parts_and_a_result_with_a_number_or_a_check():
    assert len(PACK["stories"]) >= 2
    for s in PACK["stories"]:
        for part in ("situation", "task", "action", "result"):
            assert s[part].strip(), f"{s['id']}: empty {part}"
        assert re.search(r"\d|stops|test|written down", s["result"]), (
            f"{s['id']}: a result you can check"
        )


def test_known_limits_are_stated_before_the_interviewer_asks():
    assert len(PACK["known_limits"]) >= 3
    assert any("never" in x.lower() or "not" in x.lower() for x in PACK["known_limits"])
