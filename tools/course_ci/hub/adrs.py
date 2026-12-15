"""Index of docs/adr/NNNN-*.md: number, title, status, date, read from the files."""

from __future__ import annotations

import re
from pathlib import Path

_FILE = re.compile(r"^(\d{4})-(.+)\.md$")
_TITLE = re.compile(r"^#\s+(?:\d{4}\.?\s*)?(.+?)\s*$", re.M)
_STATUS = re.compile(r"\*\*Status:\*\*\s*(.+)")
_DATE = re.compile(r"\*\*Date:\*\*\s*(\d{4}-\d{2}-\d{2})")


def read_adrs(repo: Path) -> list[dict]:
    out = []
    for f in sorted((repo / "docs" / "adr").glob("[0-9][0-9][0-9][0-9]-*.md")):
        m = _FILE.match(f.name)
        text = f.read_text(encoding="utf8")
        title = _TITLE.search(text)
        status = _STATUS.search(text)
        date = _DATE.search(text)
        out.append(
            {
                "id": m.group(1),
                "slug": m.group(2),
                "title_en": title.group(1) if title else m.group(2),
                "status": (status.group(1).strip() if status else "Accepted")
                .split(" ")[0]
                .rstrip(",."),
                "date": date.group(1) if date else None,
                "path": f"docs/adr/{f.name}",
            }
        )
    return out
