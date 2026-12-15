"""Keeps `lessons:` in every glossary entry in step with the lessons that introduce the term.

A lesson teaches a term when the term is in the lesson's front matter `terms` (the list of terms
the lesson introduces, as AUTHORING.md section 3 defines it). `prereq_terms` only assume a term, so
they do not count. The ids come out in learning-path order.

    python -m tools.course_ci link-lessons            # rewrite the `lessons:` blocks that differ
    python -m tools.course_ci link-lessons --check    # exit 1 when a block is out of date

The rewrite is a text edit of the `lessons:` block only, so the rest of each YAML file is untouched.
"""

from __future__ import annotations

import re
from pathlib import Path

from .common import Content


def expected_links(c: Content) -> dict[str, list[str]]:
    """term id -> lesson ids that introduce it, in path order."""
    out: dict[str, list[str]] = {tid: [] for tid in c.terms}
    for lid in c.path_order():
        for t in c.lessons[lid].front.get("terms") or []:
            if isinstance(t, str) and t in out and lid not in out[t]:
                out[t].append(lid)
    return out


_BLOCK = re.compile(r"^lessons:(?: \[\])?\n(?:- .*\n)*", re.M)


def _render(ids: list[str]) -> str:
    return "lessons: []\n" if not ids else "lessons:\n" + "".join(f"- {i}\n" for i in ids)


def stale(c: Content) -> dict[str, list[str]]:
    """Terms whose stored `lessons` differ from the expected list."""
    want = expected_links(c)
    return {
        tid: ids
        for tid, ids in want.items()
        if list((c.terms[tid].data or {}).get("lessons") or []) != ids
    }


def apply(c: Content) -> list[Path]:
    """Rewrite out-of-date `lessons:` blocks. Returns the files that changed."""
    changed: list[Path] = []
    want = expected_links(c)
    for tid in stale(c):
        path = c.terms[tid].path
        text = path.read_text(encoding="utf8")
        new, n = _BLOCK.subn(_render(want[tid]), text, count=1)
        if n == 0:
            new = text.rstrip("\n") + "\n" + _render(want[tid])
        if new != text:
            path.write_text(new, encoding="utf8")
            changed.append(path)
    return changed
