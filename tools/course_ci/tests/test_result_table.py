"""The helper that turns a Python problem's `result` into a table. The same file runs in the browser
(Pyodide worker), so these cases pin the contract the Hebrew prompts rely on."""

import json

import pandas as pd

from tools.course_ci.problems import RESULT_TABLE_PY, run_python


def table(x, columns=None):
    ns: dict = {}
    exec(compile(RESULT_TABLE_PY.read_text(encoding="utf-8"), "result_table.py", "exec"), ns)
    return json.loads(ns["atlas_result_table"](x, json.dumps(columns) if columns else None))


def test_list_of_dicts_uses_keys_in_first_seen_order():
    t = table([{"a": 1, "b": 2}, {"b": 3, "c": 4}])
    assert t == {"columns": ["a", "b", "c"], "rows": [[1, 2, None], [None, 3, 4]]}


def test_list_of_lists_takes_expected_columns():
    assert table([(1, "x")], ["n", "s"]) == {"columns": ["n", "s"], "rows": [[1, "x"]]}


def test_scalars_sets_and_dict():
    assert table(5, ["total"]) == {"columns": ["total"], "rows": [[5]]}
    assert table({3, 1, 2}, ["n"])["rows"] == [[1], [2], [3]]
    assert table({"a": 1, "b": None}) == {"columns": ["a", "b"], "rows": [[1, None]]}


def test_dataframe_drops_index_and_series_keeps_it():
    df = pd.DataFrame({"k": ["a", "b"], "v": [1.5, float("nan")]}, index=[7, 8])
    assert table(df) == {"columns": ["k", "v"], "rows": [["a", 1.5], ["b", None]]}
    s = pd.Series([1, 2], index=["x", "y"], name="n")
    assert table(s) == {"columns": ["index", "n"], "rows": [["x", 1], ["y", 2]]}


def test_epilogue_calls_the_learners_function():
    res = run_python(
        "CASES = [3, 4]",
        "def square(n):\n    return n * n\n",
        ["n", "sq"],
        "result = [(n, square(n)) for n in CASES]",
    )
    assert res.rows == [[3, 9], [4, 16]]
