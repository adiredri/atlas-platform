"""Check 5: coverage of the repo by lessons ("project readability", 100% is the target).

Report-only by default: the numbers are printed and attached as a warning. WS-L switches it to
enforcing with `validate --enforce-coverage`.
"""

from __future__ import annotations

import fnmatch
from pathlib import Path

import yaml

from .common import Content

CONFIG = Path(__file__).with_name("coverage.yaml")


def significant_files(repo: Path) -> list[str]:
    cfg = yaml.safe_load(CONFIG.read_text(encoding="utf8"))
    files: set[str] = set()
    for pattern in cfg["include"]:
        for p in repo.glob(pattern):
            if p.is_file():
                files.add(p.relative_to(repo).as_posix())
    return sorted(
        f for f in files if not any(fnmatch.fnmatch(f, ex) for ex in cfg.get("exclude", []))
    )


def linked_files(c: Content) -> set[str]:
    linked: set[str] = set()
    for les in c.lessons.values():
        for ref in les.front.get("code_refs") or []:
            if isinstance(ref, dict) and "path" in ref:
                linked.add(str(ref["path"]))
        for n in les.front.get("adr") or []:
            linked |= {
                p.relative_to(c.repo).as_posix()
                for p in (c.repo / "docs" / "adr").glob(f"{n}-*.md")
            }
    for t in c.tables.values():
        if isinstance(t.data, dict):
            for ref in [t.data.get("writer")] + list(t.data.get("readers") or []):
                if isinstance(ref, dict) and "path" in ref:
                    linked.add(str(ref["path"]))
    return linked


def report(c: Content) -> dict:
    files = significant_files(c.repo)
    linked = linked_files(c)
    hit = [f for f in files if f in linked]
    return {
        "significant": len(files),
        "linked": len(hit),
        "percent": round(100 * len(hit) / len(files), 1) if files else 100.0,
        "unlinked": [f for f in files if f not in linked],
    }


def check(c: Content, enforce: bool = False) -> dict:
    r = report(c)
    msg = f"{r['linked']}/{r['significant']} significant repo files are linked from a lesson ({r['percent']}%)"
    if r["unlinked"]:
        msg += f"; first unlinked: {', '.join(r['unlinked'][:5])}"
    (c.error if enforce and r["unlinked"] else c.warn)("coverage", c.rel(c.root), msg)
    return r
