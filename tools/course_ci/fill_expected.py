"""Authoring helper: fill in `expected` of Python arena problems by running their solution.

    python -m tools.course_ci.fill_expected course/problems/python/py-001.yaml [more files]

The solution is run exactly as the content CI runs it (`problems.run_python`, same code as the browser), so a
problem written with this tool passes `validate`. Review the printed table: the tool cannot know whether the
solution is *right*, only what it produces. Files that already have `expected` are refreshed, never skipped.
Only `lang: python` is handled; SQL problems compute theirs against a dataset.
"""

from __future__ import annotations

import sys
from pathlib import Path

import yaml

from .problems import run_python


class _Dumper(yaml.SafeDumper):
    pass


def _str(dumper: yaml.SafeDumper, data: str):
    style = "|" if "\n" in data else None
    return dumper.represent_scalar("tag:yaml.org,2002:str", data, style=style)


_Dumper.add_representer(str, _str)


def dump(data: dict) -> str:
    return yaml.dump(data, Dumper=_Dumper, allow_unicode=True, sort_keys=False, width=100)


def fill(path: Path) -> list[str]:
    d = yaml.safe_load(path.read_text(encoding="utf-8"))
    if d.get("lang") != "python":
        raise SystemExit(f"{path}: only lang: python is handled")
    cols = d.get("expected", {}).get("columns") or d.get("columns_hint") or []
    res = run_python(d.get("python_prelude"), d["solution"], cols, d.get("python_epilogue"))
    d.pop("columns_hint", None)
    d["expected"] = {"columns": res.columns, "rows": res.rows}
    # keep `expected` where the schema's author order puts it (after solution)
    order = [k for k in d if k != "expected"]
    i = order.index("solution") + 1 if "solution" in order else len(order)
    order.insert(i, "expected")
    path.write_text(dump({k: d[k] for k in order}), encoding="utf-8")
    return [f"{path.name}: {len(res.rows)} rows x {len(res.columns)} columns: {res.columns} {res.rows[:3]}"]


def main(argv: list[str]) -> int:
    if not argv:
        print(__doc__)
        return 2
    for a in argv:
        for line in fill(Path(a)):
            print(line)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
