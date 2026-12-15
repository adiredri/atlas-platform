"""The Python port of the site's checker must behave like site/src/engines/check/checker.ts."""

from __future__ import annotations

from tools.course_ci.checker import ResultSet, cells_equal, check


def spec(rows, mode="unordered", **kw):
    return {"expected": {"columns": ["id", "v"], "rows": rows}, "compare": {"mode": mode, **kw}}


R = ResultSet(["id", "v"], [["a", 1], ["b", 2]])


def test_correct_in_any_order_unless_ordered():
    assert check(spec([["b", 2], ["a", 1]]), R).kind == "correct"
    assert check(spec([["b", 2], ["a", 1]], "ordered"), R).kind == "order"


def test_numbers_default_tolerance_and_tolerance_mode():
    near = ResultSet(["id", "v"], [["a", 1.004], ["b", 2]])
    assert check(spec([["a", 1], ["b", 2]]), near).kind == "values"
    assert check(spec([["a", 1], ["b", 2]], "tolerance"), near).ok  # default 0.01 in tolerance mode
    assert not check(spec([["a", 1], ["b", 2]], "tolerance", tolerance=0.001), near).ok


def test_booleans_match_one_and_zero_but_strings_match_exactly():
    assert cells_equal(True, 1) and cells_equal(0, False)
    assert not cells_equal("1", "01")  # both strings: exact
    assert cells_equal("1.0", 1)  # string vs number: numeric


def test_column_names_are_case_insensitive_and_checked():
    ok = ResultSet(["ID", " V "], [["a", 1], ["b", 2]])
    assert check(spec([["a", 1], ["b", 2]]), ok).ok
    bad = ResultSet(["id", "total"], [["a", 1], ["b", 2]])
    assert check(spec([["a", 1], ["b", 2]]), bad).kind == "column_names"
    assert check(spec([["a", 1], ["b", 2]], ignore_column_names=True), bad).ok


def test_ignore_column_order_aligns_by_name():
    swapped = ResultSet(["v", "id"], [[1, "a"], [2, "b"]])
    assert check(spec([["a", 1], ["b", 2]], ignore_column_order=True), swapped).ok
    assert not check(spec([["a", 1], ["b", 2]]), swapped).ok


def test_structural_feedback_kinds():
    assert check(spec([["a", 1]]), None).kind == "no_result"
    assert check(spec([["a", 1]]), ResultSet(["id"], [["a"]])).kind == "column_count"
    assert check(spec([["a", 1]]), ResultSet(["id", "v"], [["a", 1], ["b", 2]])).kind == "row_count"
    assert check(spec([["a", 1]]), ResultSet(["id", "v"], [["a", 9]])).kind == "values"


def test_diagnostics_first_match_wins_and_all_when_types_work():
    diags = [
        {"when": {"type": "row_count", "gt": 5}, "message_he": "x"},
        {
            "when": {
                "type": "all",
                "of": [
                    {"type": "cell", "key_col": "id", "key": "a", "col": "v", "equals": 2},
                    {"type": "has_nulls", "col": "v"},
                ],
            },
            "message_he": "y",
        },
        {"when": {"type": "duplicate_rows"}, "message_he": "z"},
        {"when": {"type": "contains_row", "row": ["b", 2]}, "message_he": "w"},
    ]
    s = {**spec([["a", 1]]), "diagnostics": diags}
    assert check(s, ResultSet(["id", "v"], [["a", 1], ["a", 1]])).diagnostic_index == 2
    assert check(s, ResultSet(["id", "v"], [["b", 2]])).diagnostic_index == 3
    assert check(s, ResultSet(["id", "v"], [["q", 9]])).kind == "values"
    s["diagnostics"] = [{"when": {"type": "order_only"}, "message_he": "o"}]
    s["compare"] = {"mode": "ordered"}
    s["expected"]["rows"] = [["a", 1], ["b", 2]]
    assert check(s, ResultSet(["id", "v"], [["b", 2], ["a", 1]])).diagnostic_index == 0
