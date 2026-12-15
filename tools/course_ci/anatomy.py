"""Check 2: the lesson body has exactly the 10 H2 sections, in the fixed order (spec #anatomy)."""

from __future__ import annotations

import re
from functools import lru_cache

import yaml

from .common import SCHEMA_DIR, Content

_H2 = re.compile(r"^##[ \t]+(.+?)[ \t]*$")
_FENCE = re.compile(r"^(```|~~~)")


@lru_cache(maxsize=1)
def anatomy() -> list[dict]:
    return yaml.safe_load((SCHEMA_DIR / "anatomy.yaml").read_text(encoding="utf8"))


def split_sections(body: str) -> list[tuple[str, str, int]]:
    """Return [(heading, text, line_offset_of_heading)] for every H2, ignoring fenced code."""
    sections: list[tuple[str, list[str], int]] = []
    in_fence = False
    for i, line in enumerate(body.splitlines()):
        if _FENCE.match(line.strip()):
            in_fence = not in_fence
        m = None if in_fence else _H2.match(line)
        if m:
            sections.append((m.group(1), [], i))
        elif sections:
            sections[-1][1].append(line)
    return [(h, "\n".join(t).strip(), i) for h, t, i in sections]


def preamble(body: str) -> str:
    """Text before the first H2 (must be empty)."""
    first = re.search(r"^##[ \t]", body, re.M)
    return (body[: first.start()] if first else body).strip()


def check(c: Content) -> None:
    spec = anatomy()
    want = [s["heading"] for s in spec]
    for lid, les in c.lessons.items():
        secs = split_sections(les.body)
        got = [h for h, _, _ in secs]
        if got != want:
            missing = [h for h in want if h not in got]
            extra = [h for h in got if h not in want]
            msg = "H2 sections must be exactly the 10-part anatomy in order."
            if missing:
                msg += f" Missing: {', '.join(missing)}."
            if extra:
                msg += f" Unexpected: {', '.join(extra)}."
            if not missing and not extra:
                msg += f" Wrong order: {' | '.join(got)}"
            c.error("anatomy", les.path, msg)
            continue
        if preamble(les.body):
            c.error(
                "anatomy", les.path, "text before the first H2 section; put it inside a section"
            )
        for (h, text, off), s in zip(secs, spec):
            if not s["data_driven"] and len(text) < 40:
                c.error(
                    "anatomy",
                    f"{c.rel(les.path)}:{les.body_line + off}",
                    f"section '{h}' is empty or too short (needs real content)",
                )
