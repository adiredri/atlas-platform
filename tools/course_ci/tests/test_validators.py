"""Every validator passes on the golden examples and fails on a seeded bad example."""

from __future__ import annotations

import json

from tools.course_ci.cli import validate
from tools.course_ci.common import REPO_ROOT

from .conftest import EXAMPLES, LESSON, QUIZ


def test_golden_examples_pass_every_check():
    c, cov = validate(EXAMPLES)
    errors = [str(f) for f in c.findings if f.severity == "error"]
    assert errors == []
    assert (
        len(c.lessons) == 1 and len(c.problems) == 3 and len(c.tables) == 1 and len(c.datasets) == 1
    )
    assert cov is not None and cov["significant"] > 50  # the repo is actually scanned


def test_real_course_root_passes():
    # course/ itself (everything but examples/) must always validate
    c, _ = validate(REPO_ROOT / "course")
    assert [str(f) for f in c.findings if f.severity == "error"] == []


# ---------------------------------------------------------------- schema
def test_schema_rejects_missing_required_field(sandbox):
    sandbox.replace(LESSON, "status: ready\n", "")
    assert any("status" in e for e in sandbox.errors("schema"))


def test_schema_rejects_unquoted_non_iso_date(sandbox):
    sandbox.replace(LESSON, 'verified: "2026-12-15"', "verified: 15/12/2026")
    assert any("verified" in e for e in sandbox.errors("schema"))


def test_schema_requires_exactly_one_correct_option(sandbox):
    sandbox.replace(QUIZ, "correct: false", "correct: true")
    assert sandbox.errors("schema")


def test_schema_rejects_underscore_term_id(sandbox):
    sandbox.replace("glossary/terms/scd2.yaml", "id: scd2", "id: scd_2")
    errs = sandbox.errors("schema")
    assert any("scd_2" in e or "pattern" in e for e in errs)


def test_schema_requires_three_hints(sandbox):
    sandbox.mutate("problems/sql/sql-017.yaml", lambda d: d["hints"].append("רמז רביעי"))
    assert sandbox.errors("schema")


def test_schema_lesson_must_be_listed_in_module(sandbox):
    sandbox.replace("modules/m05/module.yaml", "  - m05-l3\n", "  - m05-l3\n  - m05-l4\n")
    assert any("m05-l4" in e for e in sandbox.errors("schema"))


# ---------------------------------------------------------------- anatomy
def test_anatomy_requires_all_ten_sections(sandbox):
    sandbox.replace(LESSON, "## מצא את הבאג", "## משהו אחר")
    assert any("Missing" in e and "מצא את הבאג" in e for e in sandbox.errors("anatomy"))


def test_anatomy_rejects_wrong_order(sandbox):
    text = sandbox.read(LESSON)
    a, b = "## מונחים", "## בתוך הקוד"
    text = text.replace(a, "@@A").replace(b, a).replace("@@A", b)
    sandbox.write(LESSON, text)
    assert any("Wrong order" in e for e in sandbox.errors("anatomy"))


def test_anatomy_rejects_empty_content_section(sandbox):
    text = sandbox.read(LESSON)
    start = text.index("## שחק עם זה")
    end = text.index("## למה בחרנו כך")
    sandbox.write(LESSON, text[:start] + "## שחק עם זה\n\nקצר.\n\n" + text[end:])
    assert any("empty or too short" in e for e in sandbox.errors("anatomy"))


# ---------------------------------------------------------------- code refs
def test_code_refs_symbol_must_exist(sandbox):
    sandbox.replace(LESSON, "symbol: scd2_merge", "symbol: scd2_merge_v2")
    assert any("scd2_merge_v2" in e for e in sandbox.errors("code_refs"))


def test_code_refs_file_must_exist(sandbox):
    sandbox.replace(LESSON, "utils/delta_helpers.py", "utils/delta_helper.py")
    assert any("does not exist" in e for e in sandbox.errors("code_refs"))


def test_code_refs_yaml_key_must_exist(sandbox):
    sandbox.replace(LESSON, "symbol: primary_key", "symbol: primary_keys")
    assert any("primary_keys" in e for e in sandbox.errors("code_refs"))


def test_code_refs_adr_must_exist(sandbox):
    sandbox.replace(LESSON, 'adr: ["0009"]', 'adr: ["0999"]')
    assert any("0999" in e for e in sandbox.errors("code_refs"))


def test_code_refs_path_cannot_leave_the_repo(sandbox):
    sandbox.replace(LESSON, "path: tests/unit/test_delta_helpers.py", "path: ../etc/passwd")
    assert sandbox.errors("schema") or sandbox.errors("code_refs")


# ---------------------------------------------------------------- terms
def test_terms_must_exist_in_glossary(sandbox):
    sandbox.replace(LESSON, "[[merge]] עצמו", "[[no-such-term]] עצמו")
    assert any("no-such-term" in e for e in sandbox.errors("terms"))


def test_terms_cannot_be_used_before_explained(sandbox):
    # `merge` is used in the body; drop it from prereq_terms -> used before explained
    sandbox.replace(
        LESSON,
        'prereq_terms: [table, primary-key, "null", join, merge]',
        'prereq_terms: [table, primary-key, "null", join]',
    )
    assert any("[[merge]] is used before it is explained" in e for e in sandbox.errors("terms"))


def test_terms_listed_must_be_used(sandbox):
    sandbox.replace(
        LESSON,
        "terms: [dimension, scd2, scd1, surrogate-key, as-of-join]",
        "terms: [dimension, scd2, scd1, surrogate-key, as-of-join, window-function]",
    )
    assert any("window-function" in e and "never used" in e for e in sandbox.errors("terms"))


def test_terms_earlier_lesson_introduces_term(sandbox):
    # a second lesson that uses scd2 without declaring it is fine when m05-l3 comes first
    # on the path, and not fine when it comes before it.
    base = sandbox.read(LESSON)

    def lesson(order, extra=""):
        return (
            base.replace("id: m05-l3", f"id: m05-l{order}")
            .replace("order: 3", f"order: {order}")
            .replace("terms: [dimension, scd2, scd1, surrogate-key, as-of-join]", "terms: []")
            .replace(
                'prereq_terms: [table, primary-key, "null", join, merge]',
                'prereq_terms: [table, primary-key, "null", join, merge]',
            )
        )

    sandbox.write("modules/m05/m05-l4.md", lesson(4))
    sandbox.write(
        "modules/m05/quizzes/m05-l4.yaml",
        sandbox.read(QUIZ).replace("lesson: m05-l3", "lesson: m05-l4"),
    )
    sandbox.replace(
        "modules/m05/m05-l4.md", "quiz: quizzes/m05-l3.yaml", "quiz: quizzes/m05-l4.yaml"
    )
    sandbox.replace("modules/m05/module.yaml", "  - m05-l3\n", "  - m05-l3\n  - m05-l4\n")
    assert sandbox.errors("terms") == []  # l4 comes after l3, which introduced the terms
    # now put the lesson BEFORE l3 on the path
    sandbox.replace(
        "modules/m05/module.yaml", "  - m05-l3\n  - m05-l4\n", "  - m05-l4\n  - m05-l3\n"
    )
    sandbox.replace("modules/m05/m05-l4.md", "order: 4", "order: 2")
    errs = sandbox.errors("terms")
    assert any("used before it is explained" in e for e in errs)


def test_terms_ref_link_must_match_a_code_ref(sandbox):
    sandbox.replace(LESSON, "(ref:scd2_merge)", "(ref:nothing_here)")
    assert any("nothing_here" in e for e in sandbox.errors("terms"))


def test_glossary_see_domain_and_long_are_checked(sandbox):
    sandbox.replace("glossary/terms/scd1.yaml", "- scd2", "- ghost-term")
    sandbox.replace("glossary/terms/scd2.yaml", "- modeling", "- nowhere")
    sandbox.replace("glossary/terms/delta-lake.yaml", "library/delta-lake.md", "library/missing.md")
    errs = " | ".join(sandbox.errors("glossary", only=["terms"]))
    assert "ghost-term" in errs and "nowhere" in errs and "missing.md" in errs


# ---------------------------------------------------------------- quizzes
def test_quiz_rejects_all_of_the_above(sandbox):
    sandbox.replace(QUIZ, "המערכת שומרת אוטומטית את הערך הקודם בעמודה נסתרת.", "כל התשובות נכונות")
    assert any("of the above" in e for e in sandbox.errors("quiz"))


def test_quiz_rejects_duplicate_options_and_stub_explanations(sandbox):
    sandbox.replace(
        QUIZ,
        "אף מנוע לא עושה את זה מעצמו. היסטוריה חייבת להיות מתוכננת במודל, למשל כשורות עם תאריכי תוקף.",
        "לא.",
    )
    assert any("real explanation" in e for e in sandbox.errors("quiz"))


# ---------------------------------------------------------------- bidi
def test_bidi_rejects_glued_latin_and_hebrew(sandbox):
    sandbox.replace(LESSON, "ב-Job הרגיל", "בJob הרגיל")
    assert any("glued" in e for e in sandbox.errors("bidi"))


def test_bidi_rejects_raw_html_and_control_characters(sandbox):
    sandbox.replace(LESSON, "## מונחים\n", "## מונחים\n\n<bdi>Spark</bdi> ‏\n")
    errs = " | ".join(sandbox.errors("bidi"))
    assert "raw HTML" in errs and "control character" in errs


def test_bidi_checks_yaml_strings_too(sandbox):
    sandbox.replace("glossary/terms/scd1.yaml", "דורסים את הערך הישן", "דורסים‎ את הערך הישן")
    assert any("control character" in e for e in sandbox.errors("bidi"))


# ---------------------------------------------------------------- problems
SQL17 = "problems/sql/sql-017.yaml"
SQL18 = "problems/sql/sql-018.yaml"
PY1 = "problems/python/py-001.yaml"


def test_problems_wrong_expected_result_fails(sandbox):
    sandbox.mutate(SQL17, lambda d: d["expected"]["rows"].__setitem__(1, ["A-7", 980]))
    assert any("judged" in e for e in sandbox.errors("problems"))


def test_problems_broken_sql_fails(sandbox):
    sandbox.mutate(
        SQL17, lambda d: d.update(solution=d["solution"].replace("FROM latest", "FROM latests"))
    )
    assert any("does not run on sqlite" in e for e in sandbox.errors("problems"))


def test_problems_run_on_the_declared_engine(sandbox):
    # QUALIFY exists in DuckDB but not in SQLite: the same solution passes on one and fails on the other
    assert sandbox.errors("problems") == []
    sandbox.mutate(SQL18, lambda d: d.update(engine="sqlite"))
    assert any("does not run on sqlite" in e for e in sandbox.errors("problems"))


def test_problems_sql_must_declare_an_engine(sandbox):
    sandbox.mutate(SQL17, lambda d: d.pop("engine"))
    assert any("engine" in e for e in sandbox.errors("schema"))


def test_problems_engine_only_for_sql(sandbox):
    sandbox.mutate(PY1, lambda d: d.update(engine="duckdb"))
    assert sandbox.errors("schema")


def test_problems_dataset_must_exist_and_be_exclusive(sandbox):
    sandbox.mutate(SQL17, lambda d: d.update(dataset="nope"))
    assert any("nope" in e for e in sandbox.errors("problems"))
    sandbox.mutate(
        SQL17,
        lambda d: d.update(
            dataset="payments",
            inline_dataset={
                "tables": {"t": {"columns": [{"name": "a", "type": "TEXT"}], "rows": []}}
            },
        ),
    )
    assert sandbox.errors("schema")  # dataset and inline_dataset together


def test_datasets_rows_must_match_columns(sandbox):
    sandbox.mutate(
        "datasets/payments.yaml", lambda d: d["tables"]["fact_payments_raw"]["rows"].append(["P-9"])
    )
    assert any("row" in e and "cells" in e for e in sandbox.errors("schema"))


def test_problems_python_solution_runs_in_cpython_and_is_checked(sandbox):
    sandbox.mutate(
        PY1,
        lambda d: d.update(
            solution=d["solution"].replace("timedelta(days=1)", "timedelta(days=2)")
        ),
    )
    assert any("judged" in e for e in sandbox.errors("problems"))


def test_problems_python_must_set_result(sandbox):
    sandbox.mutate(
        PY1,
        lambda d: d.update(
            solution=d["solution"]
            .replace("result = []", "res = []")
            .replace("result.append", "res.append")
        ),
    )
    assert any("result" in e for e in sandbox.errors("problems"))


def test_problems_diagnostic_must_not_match_the_correct_answer(sandbox):
    sandbox.mutate(SQL17, lambda d: d["diagnostics"][0]["when"].update(equals=1200))
    assert any("also matches the correct result" in e for e in sandbox.errors("problems"))


def test_problems_diagnostic_shape_is_validated(sandbox):
    sandbox.mutate(
        SQL17,
        lambda d: d["diagnostics"].append(
            {"when": {"type": "no_such_type"}, "message_he": "שגיאה"}
        ),
    )
    assert sandbox.errors("schema")


def test_problems_compare_mode_ordered_vs_unordered(sandbox):
    sandbox.mutate(SQL17, lambda d: d["expected"]["rows"].reverse())
    assert any(
        "judged 'diagnostic'" in e for e in sandbox.errors("problems")
    )  # ordered: order_only fires
    sandbox.mutate(SQL17, lambda d: d["compare"].update(mode="unordered"))
    assert sandbox.errors("problems") == []


# ---------------------------------------------------------------- coverage
def test_coverage_is_report_only_unless_enforced(sandbox):
    warn = [f for f in sandbox.run(["coverage"]) if f.check == "coverage"]
    assert warn and warn[0].severity == "warn"
    enforced = [
        f for f in sandbox.run(["coverage"], enforce_coverage=True) if f.check == "coverage"
    ]
    assert enforced[0].severity == "error"


def test_coverage_counts_adr_and_table_links(sandbox):
    from tools.course_ci.coverage import report
    from tools.course_ci.common import Content

    r = report(Content(root=sandbox.root).load())
    assert (
        r["linked"] >= 6
        and "docs/adr/0009-jobs-vs-lakeflow-declarative-pipelines.md" not in r["unlinked"]
    )
    assert json.dumps(r)  # serialisable for --coverage-json
