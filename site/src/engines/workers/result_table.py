"""Turns the value a Python arena problem leaves in `result` into a table.

ONE source of truth for two runners: the browser worker (bundled as text by prepare-assets, runs in
Pyodide) and the content CI (tools/course_ci/problems.py reads this file and runs it in CPython).
Keep it dependency-free: pandas is used only if the learner's code already imported it.

Rules (the Hebrew arena prompt tells learners the same thing):
  DataFrame            columns and rows as they are; the index is dropped (reset_index() to keep it)
  Series               becomes a frame: index column(s) plus one value column named like the series
  list of dicts        columns = keys in order of first appearance
  list of lists/tuples columns = the problem's expected columns
  list/tuple/set/gen   of scalars: one column (a set is sorted first)
  dict                 one row, the keys are the columns
  anything else        one row, one column
"""

import json
import math
import sys


def _cell(v):
    if v is None or isinstance(v, (bool, str)):
        return v
    if hasattr(v, "item") and not isinstance(v, (int, float)):
        try:
            v = v.item()
        except Exception:
            return str(v)
    if isinstance(v, float):
        return None if math.isnan(v) or math.isinf(v) else v
    if isinstance(v, int):
        return v
    if hasattr(v, "isoformat"):
        return v.isoformat()
    try:
        return float(v) if type(v).__name__ == "Decimal" else str(v)
    except Exception:
        return str(v)


def _names(columns, n, default):
    if columns and len(columns) == n:
        return [str(c) for c in columns]
    return [default] if n == 1 else ["c%d" % (i + 1) for i in range(n)]


def atlas_result_table(x, columns=None):
    if isinstance(columns, str):
        columns = json.loads(columns)
    pd = sys.modules.get("pandas")
    if pd is not None and isinstance(x, pd.Series):
        x = x.to_frame(name=str(x.name) if x.name is not None else "value").reset_index()
    if pd is not None and isinstance(x, pd.DataFrame):
        return json.dumps(
            {
                "columns": [str(c) for c in x.columns],
                "rows": json.loads(x.to_json(orient="values", date_format="iso")),
            }
        )
    if isinstance(x, dict):
        keys = list(x.keys())
        out = {"columns": [str(k) for k in keys], "rows": [[_cell(x[k]) for k in keys]]}
        return json.dumps(out)
    if isinstance(x, (set, frozenset)):
        try:
            x = sorted(x)
        except TypeError:
            x = sorted(x, key=repr)
    if hasattr(x, "__next__"):
        x = list(x)
    if isinstance(x, (list, tuple)):
        if x and all(isinstance(r, dict) for r in x):
            cols = []
            for r in x:
                for k in r:
                    if k not in cols:
                        cols.append(k)
            return json.dumps(
                {"columns": [str(c) for c in cols], "rows": [[_cell(r.get(c)) for c in cols] for r in x]}
            )
        if x and all(isinstance(r, (list, tuple)) for r in x):
            n = max(len(r) for r in x)
            return json.dumps(
                {
                    "columns": _names(columns, n, "value"),
                    "rows": [[_cell(v) for v in r] + [None] * (n - len(r)) for r in x],
                }
            )
        return json.dumps({"columns": _names(columns, 1, "value"), "rows": [[_cell(v)] for v in x]})
    return json.dumps({"columns": _names(columns, 1, "value"), "rows": [[_cell(x)]]})
