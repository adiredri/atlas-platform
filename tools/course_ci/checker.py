"""Python port of the site's answer checker (site/src/engines/check/checker.ts, WS-C).

CI uses it to prove that every problem's solution is judged `correct` and that no diagnostic
fires on the correct result, with exactly the semantics the learner meets in the browser.
Keep it in step with checker.ts: same defaults, same order of feedback.
"""

from __future__ import annotations

import datetime as dt
import decimal
from dataclasses import dataclass
from typing import Any

DEFAULT_TOLERANCE = 1e-6
LOOSE_TOLERANCE = 0.01

Rows = list[list[Any]]


@dataclass
class ResultSet:
    columns: list[str]
    rows: Rows


@dataclass
class Outcome:
    ok: bool
    kind: str  # correct | diagnostic | no_result | column_count | column_names | row_count | order | values
    diagnostic_index: int | None = None


def to_cell(v: Any) -> Any:
    """Normalise an engine value to a JSON-like cell (what the site's ResultSet holds)."""
    if v is None or isinstance(v, (bool, str)):
        return v
    if isinstance(v, (int, float)):
        return v
    if isinstance(v, decimal.Decimal):
        return float(v)
    if isinstance(v, dt.datetime):
        return v.isoformat(sep=" ")
    if isinstance(v, dt.date):
        return v.isoformat()
    return str(v)


def _num(v: Any) -> float | None:
    if isinstance(v, bool):
        return 1.0 if v else 0.0
    if isinstance(v, (int, float)):
        return float(v) if v == v and abs(v) != float("inf") else None
    if isinstance(v, str):
        s = v.strip()
        if not s:
            return None
        try:
            f = float(s)
        except ValueError:
            return None
        return f if f == f and abs(f) != float("inf") else None
    return None


def cells_equal(a: Any, b: Any, tol: float = DEFAULT_TOLERANCE) -> bool:
    if a is None or b is None:
        return a is b
    if isinstance(a, str) and isinstance(b, str):
        return a == b
    na, nb = _num(a), _num(b)
    if na is not None and nb is not None:
        return abs(na - nb) <= tol
    return a == b


def _rows_equal(a: list, b: list, tol: float) -> bool:
    return len(a) == len(b) and all(cells_equal(x, y, tol) for x, y in zip(a, b))


def _unmatched(expected: Rows, user: Rows, tol: float) -> int:
    used = [False] * len(user)
    bad = 0
    for e in expected:
        for i, u in enumerate(user):
            if not used[i] and _rows_equal(e, u, tol):
                used[i] = True
                break
        else:
            bad += 1
    return bad


def _norm(name: str) -> str:
    return name.strip().lower()


def _align(expected: ResultSet, user: ResultSet) -> ResultSet | None:
    idx = [
        next((j for j, u in enumerate(user.columns) if _norm(u) == _norm(c)), -1)
        for c in expected.columns
    ]
    if (
        any(i < 0 for i in idx)
        or len(set(idx)) != len(idx)
        or len(user.columns) != len(expected.columns)
    ):
        return None
    return ResultSet([user.columns[i] for i in idx], [[r[i] for i in idx] for r in user.rows])


def _col(user: ResultSet, name: str) -> int:
    return next((i for i, c in enumerate(user.columns) if _norm(c) == _norm(name)), -1)


def _cmp(n: int, c: dict) -> bool:
    if "eq" in c and n != c["eq"]:
        return False
    if "ne" in c and n == c["ne"]:
        return False
    if "gt" in c and not n > c["gt"]:
        return False
    if "lt" in c and not n < c["lt"]:
        return False
    return True


def eval_when(when: dict, user: ResultSet, tol: float, order_only: bool) -> bool:
    t = when["type"]
    if t == "column_count":
        return _cmp(len(user.columns), when)
    if t == "columns_missing":
        return any(_col(user, n) < 0 for n in when["names"])
    if t == "row_count":
        return _cmp(len(user.rows), when)
    if t == "cell":
        k, c = _col(user, when["key_col"]), _col(user, when["col"])
        if k < 0 or c < 0:
            return False
        row = next((r for r in user.rows if cells_equal(r[k], when["key"], tol)), None)
        return row is not None and cells_equal(row[c], when["equals"], tol)
    if t == "contains_row":
        return any(_rows_equal(r, when["row"], tol) for r in user.rows)
    if t == "missing_row":
        return not any(_rows_equal(r, when["row"], tol) for r in user.rows)
    if t == "order_only":
        return order_only
    if t == "has_nulls":
        if "col" not in when:
            return any(v is None for r in user.rows for v in r)
        c = _col(user, when["col"])
        return c >= 0 and any(r[c] is None for r in user.rows)
    if t == "duplicate_rows":
        rows = user.rows
        return any(
            _rows_equal(rows[i], rows[j], tol)
            for i in range(len(rows))
            for j in range(i + 1, len(rows))
        )
    if t == "all":
        return all(eval_when(w, user, tol, order_only) for w in when["of"])
    if t == "any":
        return any(eval_when(w, user, tol, order_only) for w in when["of"])
    return False


def check(spec: dict, user_result: ResultSet | None) -> Outcome:
    """spec: {expected: {columns, rows}, compare?: {...}, diagnostics?: [...]} (a problem document)."""
    if user_result is None or not user_result.columns:
        return Outcome(False, "no_result")
    opts = spec.get("compare") or {}
    mode = opts.get("mode", "unordered")
    tol = opts.get("tolerance", LOOSE_TOLERANCE if mode == "tolerance" else DEFAULT_TOLERANCE)
    expected = ResultSet(spec["expected"]["columns"], spec["expected"]["rows"])
    user = user_result
    same_count = len(user.columns) == len(expected.columns)
    if same_count and opts.get("ignore_column_order") and not opts.get("ignore_column_names"):
        user = _align(expected, user) or user
    names_ok = opts.get("ignore_column_names") is True or (
        same_count and all(_norm(c) == _norm(u) for c, u in zip(expected.columns, user.columns))
    )
    if not same_count:
        rows_ok = False
    elif mode == "ordered":
        rows_ok = len(expected.rows) == len(user.rows) and all(
            _rows_equal(e, u, tol) for e, u in zip(expected.rows, user.rows)
        )
    else:
        rows_ok = (
            len(expected.rows) == len(user.rows) and _unmatched(expected.rows, user.rows, tol) == 0
        )
    if same_count and names_ok and rows_ok:
        return Outcome(True, "correct")
    order_only = (
        same_count
        and mode == "ordered"
        and len(expected.rows) == len(user.rows)
        and _unmatched(expected.rows, user.rows, tol) == 0
    )
    for i, d in enumerate(spec.get("diagnostics") or []):
        if eval_when(d["when"], user, tol, order_only):
            return Outcome(False, "diagnostic", i)
    if not same_count:
        return Outcome(False, "column_count")
    if not names_ok:
        return Outcome(False, "column_names")
    if len(expected.rows) != len(user.rows):
        return Outcome(False, "row_count")
    if order_only:
        return Outcome(False, "order")
    return Outcome(False, "values")
