"""link-lessons keeps each term's `lessons:` in step with the lessons that introduce it."""

from __future__ import annotations

from tools.course_ci import link_lessons
from tools.course_ci.cli import load_content



def test_stale_list_is_found_and_rewritten(sandbox):
    # the golden lesson introduces some terms; make one term's list wrong on purpose
    c = load_content(sandbox.root)
    taught = [t for t in c.lessons["m05-l3"].front["terms"] if t in c.terms]
    assert taught, "the golden lesson should introduce at least one known term"
    term = taught[0]
    sandbox.mutate(f"glossary/terms/{term}.yaml", lambda d: d.update({"lessons": []}))
    c = load_content(sandbox.root)
    assert term in link_lessons.stale(c)
    changed = link_lessons.apply(c)
    assert any(p.stem == term for p in changed)
    c = load_content(sandbox.root)
    assert link_lessons.stale(c) == {}
    assert c.terms[term].data["lessons"] == ["m05-l3"]


def test_prereq_terms_do_not_count_as_teaching(sandbox):
    c = load_content(sandbox.root)
    want = link_lessons.expected_links(c)
    taught = set(c.lessons["m05-l3"].front["terms"])
    for term, ids in want.items():
        assert ("m05-l3" in ids) == (term in taught)
