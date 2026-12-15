"""Check 8: every arena problem's solution actually produces its expected result, on the engine
the problem declares.

  sql     engine: sqlite  -> Python's sqlite3 (the site runs sql.js, also SQLite)
          engine: duckdb  -> the duckdb package (the site runs duckdb-wasm)
          tables come from a shared dataset (course/datasets/<name>.yaml) or `inline_dataset`,
          turned into SQL the same way the site does (site/src/engines/sql/dataset.ts)
  python  -> CPython in a separate `python -I` process with a timeout; the code must set `result`
  design  -> not executed (graded by rubric)

The result is judged by tools/course_ci/checker.py, a port of the site's checker, so CI and the
browser agree. Diagnostics must never fire on the correct result.
"""

from __future__ import annotations

import json
import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

from .checker import Outcome, ResultSet, check as check_result, eval_when, to_cell
from .common import Content

PY_TIMEOUT_S = 20

# One source of truth with the browser: the Pyodide worker bundles this same file as text.
RESULT_TABLE_PY = Path(__file__).resolve().parents[2] / "site/src/engines/workers/result_table.py"

_RUNNER = r"""
import json, sys
src = json.load(sys.stdin)
ns = {"__name__": "__problem__"}
exec(compile(src["helper"], "result_table.py", "exec"), ns)
exec(compile(src["prelude"], "<prelude>", "exec"), ns)
exec(compile(src["code"], "<solution>", "exec"), ns)
if src["epilogue"]:
    exec(compile(src["epilogue"], "<epilogue>", "exec"), ns)
if "result" not in ns:
    raise SystemExit("the solution must set a variable named `result`")
print("\n__RESULT__" + ns["atlas_result_table"](ns["result"], src["columns"]))
"""

SQLITE_TYPES = {
    "TEXT": "TEXT",
    "INTEGER": "INTEGER",
    "REAL": "REAL",
    "DATE": "TEXT",
    "TIMESTAMP": "TEXT",
    "BOOLEAN": "INTEGER",
}


def _ident(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def _literal(v: Any, typ: str, engine: str) -> str:
    if v is None:
        return "NULL"
    if typ in ("INTEGER", "REAL"):
        try:
            return (
                repr(float(v))
                if typ == "REAL" and not isinstance(v, int)
                else str(int(v) if float(v).is_integer() else float(v))
            )
        except (TypeError, ValueError):
            return "NULL"
    if typ == "BOOLEAN":
        b = v is True or v == 1 or v == "true"
        return ("1" if b else "0") if engine == "sqlite" else ("TRUE" if b else "FALSE")
    return "'" + str(v).replace("'", "''") + "'"


def load_statements(dataset: dict, engine: str) -> list[str]:
    """Same statements as buildLoadStatements() in site/src/engines/sql/dataset.ts."""
    out: list[str] = []
    for name, t in dataset["tables"].items():
        cols = ", ".join(
            f"{_ident(c['name'])} {SQLITE_TYPES[c['type']] if engine == 'sqlite' else c['type']}"
            for c in t["columns"]
        )
        out.append(f"CREATE TABLE {_ident(name)} ({cols})")
        for i in range(0, len(t["rows"]), 200):
            vals = ",\n".join(
                "("
                + ", ".join(_literal(v, t["columns"][j]["type"], engine) for j, v in enumerate(row))
                + ")"
                for row in t["rows"][i : i + 200]
            )
            out.append(f"INSERT INTO {_ident(name)} VALUES\n{vals}")
    out.extend(dataset.get("setup_sql") or [])
    return out


def run_sql(dataset: dict | None, sql: str, engine: str) -> ResultSet:
    stmts = load_statements(dataset, engine) if dataset else []
    if engine == "sqlite":
        con = sqlite3.connect(":memory:")
        try:
            for s in stmts:
                con.execute(s)
            cur = con.execute(sql)
            return ResultSet(
                [d[0] for d in cur.description], [[to_cell(v) for v in r] for r in cur.fetchall()]
            )
        finally:
            con.close()
    import duckdb  # imported lazily: only needed when a duckdb problem exists

    con = duckdb.connect(":memory:")
    try:
        for s in stmts:
            con.execute(s)
        cur = con.execute(sql)
        return ResultSet(
            [d[0] for d in cur.description], [[to_cell(v) for v in r] for r in cur.fetchall()]
        )
    finally:
        con.close()


def run_python(prelude: str | None, code: str, columns: list[str], epilogue: str | None = None) -> ResultSet:
    payload = json.dumps(
        {
            "helper": RESULT_TABLE_PY.read_text(encoding="utf-8"),
            "prelude": prelude or "",
            "code": code,
            "epilogue": epilogue or "",
            "columns": columns,
        }
    )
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
    return ResultSet(res["columns"], [[to_cell(v) for v in row] for row in res["rows"]])


def dataset_for(c: Content, p: dict) -> dict | None:
    if isinstance(p.get("inline_dataset"), dict):
        return p["inline_dataset"]
    if isinstance(p.get("dataset"), str):
        d = c.datasets.get(p["dataset"])
        return d.data if d else None
    return None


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
                if isinstance(p.get("dataset"), str) and p["dataset"] not in c.datasets:
                    c.error(
                        "problems", d.path, f"dataset {p['dataset']!r} does not exist in datasets/"
                    )
                    continue
                res = run_sql(dataset_for(c, p), p["solution"], p.get("engine", "sqlite"))
            else:
                res = run_python(
                    p.get("python_prelude"), p["solution"], exp["columns"], p.get("python_epilogue")
                )
        except Exception as e:  # noqa: BLE001 - any failure of the solution is the finding
            engine = p.get("engine", "python")
            c.error(
                "problems",
                d.path,
                f"solution does not run on {engine}: {str(e).splitlines()[0][:200]}",
            )
            continue
        out: Outcome = check_result(p, res)
        if not out.ok:
            c.error(
                "problems",
                d.path,
                f"the solution is judged {out.kind!r} by the checker (engine {p.get('engine', 'python')}): "
                f"got {res.rows[:4]} for columns {res.columns}, expected {exp['rows'][:4]}",
            )
            continue
        opts = p.get("compare") or {}
        tol = opts.get("tolerance", 0.01 if opts.get("mode") == "tolerance" else 1e-6)
        for i, dg in enumerate(p.get("diagnostics") or []):
            if (
                isinstance(dg, dict)
                and isinstance(dg.get("when"), dict)
                and eval_when(dg["when"], res, tol, False)
            ):
                c.error(
                    "problems",
                    d.path,
                    f"diagnostics[{i}] also matches the correct result, so a right answer would be called wrong",
                )
