"""Check 8: every arena problem's solution actually produces its expected result.

  sql     -> run in DuckDB (the Python package), tables built from setup.tables
  python  -> run in CPython (a separate `python -I` process with a timeout); the code must set `result`
  design  -> not executed (graded by rubric)

Comparison modes (also implemented in the site's checker, WS-C, with the same meaning):
  ordered    rows must match in order; numbers equal within 1e-9
  unordered  same rows in any order
  tolerance  like ordered, numbers within `tolerance`
`diagnostics` map known wrong answers to a Hebrew hint. A diagnostic must never fire on the
expected result (or a correct answer would be called wrong); CI checks that too.
"""

from __future__ import annotations

import datetime as dt
import decimal
import json
import subprocess
import sys
import tempfile
from typing import Any

from .common import Content

PY_TIMEOUT_S = 20

_RUNNER = r"""
import json, sys
src = json.load(sys.stdin)
ns = {"__name__": "__problem__"}
exec(compile(src["prelude"], "<prelude>", "exec"), ns)
exec(compile(src["code"], "<solution>", "exec"), ns)
if "result" not in ns:
    raise SystemExit("the solution must set a variable named `result`")
print("\n__RESULT__" + json.dumps(ns["result"], default=str))
"""


def norm_cell(v: Any) -> Any:
    if v is None or isinstance(v, bool):
        return v
    if isinstance(v, (int, float, decimal.Decimal)):
        return float(v)
    if isinstance(v, dt.datetime):
        return v.isoformat(sep=" ")
    if isinstance(v, dt.date):
        return v.isoformat()
    return str(v).replace("T", " ") if isinstance(v, str) and len(v) >= 19 and v[10] == "T" else v


def norm_rows(rows: list[list[Any]]) -> list[list[Any]]:
    return [[norm_cell(v) for v in r] for r in rows]


def _cell_eq(a: Any, b: Any, tol: float) -> bool:
    if isinstance(a, float) and isinstance(b, float):
        return abs(a - b) <= tol
    return a == b


def _rows_eq(a: list[list[Any]], b: list[list[Any]], tol: float) -> bool:
    return len(a) == len(b) and all(
        len(x) == len(y) and all(_cell_eq(p, q, tol) for p, q in zip(x, y)) for x, y in zip(a, b)
    )


def _sort_key(row: list[Any]) -> list[str]:
    return [("" if v is None else f"{v:.9f}" if isinstance(v, float) else str(v)) for v in row]


def compare(expected: dict, columns: list[str], rows: list[list[Any]]) -> tuple[bool, str]:
    """Compare a result with problem.expected. Returns (ok, why-not)."""
    want_cols = expected["columns"]
    if [c.lower() for c in columns] != [c.lower() for c in want_cols]:
        return False, f"columns {columns} != expected {want_cols}"
    mode = expected["compare"]
    tol = float(expected.get("tolerance", 1e-9)) if mode == "tolerance" else 1e-9
    got, want = norm_rows([list(r) for r in rows]), norm_rows([list(r) for r in expected["rows"]])
    if mode == "unordered":
        got, want = sorted(got, key=_sort_key), sorted(want, key=_sort_key)
    return (
        (True, "")
        if _rows_eq(got, want, tol)
        else (False, f"rows differ: got {got[:6]} expected {want[:6]}")
    )


def diagnostic_matches(when: dict, columns: list[str], rows: list[list[Any]]) -> bool:
    """True when every condition in `when` holds for this result (all conditions must hold)."""
    if "row_count" in when and len(rows) != when["row_count"]:
        return False
    if "column_count" in when and len(columns) != when["column_count"]:
        return False
    if "cell" in when:
        c = when["cell"]
        low = [x.lower() for x in columns]
        if c["column"].lower() not in low:
            return False
        idx = low.index(c["column"].lower())
        hit = [r for r in norm_rows([list(r) for r in rows]) if r and r[0] == norm_cell(c["key"])]
        if not hit or not _cell_eq(hit[0][idx], norm_cell(c["equals"]), 1e-9):
            return False
    return True


def run_sql(setup: dict | None, sql: str) -> tuple[list[str], list[list[Any]]]:
    import duckdb  # imported lazily: only needed when problems exist

    con = duckdb.connect(":memory:")
    try:
        for t in (setup or {}).get("tables") or []:
            cols = ", ".join(f'{c["name"]} {c["type"]}' for c in t["columns"])
            con.execute(f'CREATE TABLE {t["name"]} ({cols})')
            if t["rows"]:
                ph = ", ".join("?" for _ in t["columns"])
                con.executemany(f'INSERT INTO {t["name"]} VALUES ({ph})', t["rows"])
        cur = con.execute(sql)
        return [d[0] for d in cur.description], [list(r) for r in cur.fetchall()]
    finally:
        con.close()


def run_python(
    setup: dict | None, code: str, columns: list[str]
) -> tuple[list[str], list[list[Any]]]:
    payload = json.dumps({"prelude": (setup or {}).get("python_prelude", ""), "code": code})
    with tempfile.TemporaryDirectory() as tmp:
        p = subprocess.run(  # noqa: S603 - runs repo-authored content in an isolated interpreter
            [sys.executable, "-I", "-c", _RUNNER],
            input=payload,
            capture_output=True,
            text=True,
            timeout=PY_TIMEOUT_S,
            cwd=tmp,
            env={"PYTHONHASHSEED": "0", "PATH": "/usr/bin:/bin"},
        )
    if p.returncode != 0:
        raise RuntimeError((p.stderr.strip().splitlines() or ["python failed"])[-1])
    marker = p.stdout.rsplit("__RESULT__", 1)
    if len(marker) != 2:
        raise RuntimeError("no result produced")
    res = json.loads(marker[1])
    if isinstance(res, list) and res and isinstance(res[0], dict):
        return columns, [[r.get(k) for k in columns] for r in res]
    if isinstance(res, list):
        return columns, [list(r) if isinstance(r, (list, tuple)) else [r] for r in res]
    return columns, [[res]]


def check(c: Content) -> None:
    for pid, d in c.problems.items():
        p = d.data
        if not isinstance(p, dict) or p.get("lang") not in ("sql", "python"):
            continue
        if not isinstance(p.get("expected"), dict) or not isinstance(p.get("solution"), str):
            continue  # schema check reports it
        for t in p.get("topics") or []:
            if t not in c.terms:
                c.error("problems", d.path, f"topic {t!r} is not a glossary term")
        for lid in p.get("lessons") or []:
            if lid not in c.lessons:
                c.error("problems", d.path, f"lessons: {lid!r} is not a lesson")
        exp = p["expected"]
        try:
            if p["lang"] == "sql":
                cols, rows = run_sql(p.get("setup"), p["solution"])
            else:
                cols, rows = run_python(p.get("setup"), p["solution"], exp["columns"])
        except Exception as e:  # noqa: BLE001 - any failure of the solution is the finding
            c.error("problems", d.path, f"solution does not run: {str(e).splitlines()[0][:200]}")
            continue
        ok, why = compare(exp, cols, rows)
        if not ok:
            c.error(
                "problems", d.path, f"solution does not produce the expected result: {why[:300]}"
            )
            continue
        for i, dg in enumerate(p.get("diagnostics") or []):
            if (
                isinstance(dg, dict)
                and isinstance(dg.get("when"), dict)
                and diagnostic_matches(dg["when"], cols, rows)
            ):
                c.error(
                    "problems",
                    d.path,
                    f"diagnostics[{i}] also matches the correct result, so a right answer would be called wrong",
                )
