"""Lab 2 check: the split of a feature into parallel briefs is independent and verifiable.

    python -m pytest course/labs/ai/lab2_parallel_split/test_lab2.py -q

Point ATLAS_LAB2_DIR at the folder with your own briefs/ and changes.json to check your split.
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import check_split as cs  # noqa: E402

REPO = HERE.parents[3]
TARGET = Path(os.environ.get("ATLAS_LAB2_DIR") or HERE / "reference").resolve()
FILES = cs.repo_files(REPO)


def _brief(**kw):
    base = dict(
        id="a", goal="g", owns=["src/a.py"], creates=[], never_touch=[], depends_on=[],
        interface="i", commands=["pytest"], statements=["s"],
    )
    base.update(kw)
    return cs.Brief(**base)


def test_the_reference_split_is_safe_to_run_in_parallel():
    briefs = cs.load_briefs(TARGET / "briefs")
    assert cs.analyze(briefs, FILES) == []


def test_the_recorded_run_stayed_in_its_lanes():
    briefs = cs.load_briefs(TARGET / "briefs")
    changes = json.loads((TARGET / "changes.json").read_text(encoding="utf-8"))
    assert cs.check_changes(briefs, changes) == []


def test_overlapping_ownership_is_reported():
    problems = cs.analyze(
        [_brief(id="a", owns=["src/*.py"]), _brief(id="b", owns=["src/a.py"])], ["src/a.py"]
    )
    assert any("src/a.py is owned by a, b" in p for p in problems)


def test_a_brief_without_a_runnable_check_is_reported():
    problems = cs.analyze([_brief(id="a"), _brief(id="b", owns=["x"], commands=[])], [])
    assert any("b: no runnable command" in p for p in problems)


def test_a_dependency_without_an_interface_is_reported():
    a = _brief(id="a", interface="")
    b = _brief(id="b", owns=["src/b.py"], depends_on=["a"])
    assert any("a: b depends on it" in p for p in cs.analyze([a, b], []))


def test_a_cycle_is_reported():
    a = _brief(id="a", depends_on=["b"])
    b = _brief(id="b", owns=["src/b.py"], depends_on=["a"])
    assert "depends_on has a cycle" in cs.analyze([a, b], [])


def test_too_many_parallel_threads_is_reported():
    briefs = [_brief(id=f"t{i}", owns=[f"src/{i}.py"]) for i in range(cs.MAX_PARALLEL + 1)]
    assert any("threads in parallel" in p for p in cs.analyze(briefs, []))


def test_a_thread_that_left_its_lane_and_a_real_conflict_are_both_found():
    briefs = [_brief(id="a"), _brief(id="b", owns=["src/b.py"])]
    changes = {"a": ["src/a.py", "src/shared.py"], "b": ["src/b.py", "src/shared.py"]}
    problems = cs.check_changes(briefs, changes)
    assert any("a touched src/shared.py, outside its lane" in p for p in problems)
    assert any("conflict: src/shared.py changed by a, b" in p for p in problems)
