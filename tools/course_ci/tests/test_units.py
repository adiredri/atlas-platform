"""Unit tests for the building blocks: iso(), renderer safety, code refs, search, chunking."""

from __future__ import annotations

import json

import pytest

from tools.course_ci.build_content import CHUNK_LIMIT, build, normalize_search, write_area
from tools.course_ci.cli import load_content
from tools.course_ci.code_refs import RefError, resolve
from tools.course_ci.common import REPO_ROOT
from tools.course_ci.iso import iso_html, isolate_plain, unisolated_runs
from tools.course_ci.render import RenderContext, render_markdown

from .conftest import EXAMPLES


# ---------------------------------------------------------------- iso
@pytest.mark.parametrize(
    "src,expected",
    [
        (
            "הכלים: Spark, Delta ו-Unity Catalog.",
            "הכלים: <bdi>Spark</bdi>, <bdi>Delta</bdi> ו-<bdi>Unity Catalog</bdi>.",
        ),
        ("שגיאה Table not found! ולכן", "שגיאה <bdi>Table not found</bdi>! ולכן"),
        ("Auto Loader קורא", "<bdi>Auto Loader</bdi> קורא"),
        ("רק עברית", "רק עברית"),
        ("only english", "only english"),
        ("גרסה 3.5 של Spark 3.5.", "גרסה 3.5 של <bdi>Spark 3.5</bdi>."),
        ("a < b וגם Spark", "<bdi>a</bdi> &lt; <bdi>b</bdi> וגם <bdi>Spark</bdi>"),
    ],
)
def test_isolate_plain(src, expected):
    assert isolate_plain(src) == expected


def test_iso_html_skips_code_and_existing_bdi_and_is_idempotent():
    html = (
        "<p>שלום <code>Spark.read</code> ו<bdi>Delta</bdi> עם Kafka</p><pre>raw Latin עברית</pre>"
    )
    once = iso_html(html)
    assert (
        "<code>Spark.read</code>" in once
        and "<bdi>Delta</bdi>" in once
        and "<bdi>Kafka</bdi>" in once
    )
    assert "<pre>raw Latin עברית</pre>" in once
    assert iso_html(once) == once
    assert unisolated_runs(once) == []


def test_unisolated_runs_detects_leftovers():
    assert unisolated_runs("<p>שלום Spark!</p>") == ["Spark"]
    assert unisolated_runs("<p>שלום <bdi>Spark</bdi>!</p>") == []


def test_latin_only_inline_element_gets_isolated():
    assert (
        iso_html("<p>שלום <strong>Spark</strong>, <a href='/x'>SCD Type 2</a></p>").count("<bdi>")
        == 2
    )


# ---------------------------------------------------------------- renderer safety
def test_renderer_escapes_html_and_blocks_bad_links():
    out = render_markdown(
        "<script>alert(1)</script> [x](javascript:alert(1)) [y](http://insecure) ![i](https://e.com/a.png)"
    )
    assert "<script" not in out and 'href="javascript' not in out and "<img" not in out
    assert "&lt;script&gt;" in out  # shown as text, never executed
    assert 'href="http://' not in out


def test_renderer_term_links_ref_links_and_callouts():
    ctx = RenderContext(
        term_names={"scd2": "SCD Type 2"},
        code_refs=[
            {"path": "src/commissions_pipeline/utils/delta_helpers.py", "symbol": "scd2_merge"}
        ],
        repo_root=REPO_ROOT,
        sha="abc1234",
    )
    out = render_markdown(
        "[[scd2]] ו-[[scd2|טבלה]] ו-[`f`](ref:scd2_merge)\n\n:::trap\nזהירות\n:::\n", ctx
    )
    assert 'href="/term/scd2"' in out and 'data-term="scd2"' in out
    assert "blob/abc1234/src/commissions_pipeline/utils/delta_helpers.py#L110" in out
    assert 'class="callout callout-trap"' in out
    assert ctx.problems == []


def test_renderer_does_not_expand_terms_inside_code():
    out = render_markdown("`[[scd2]]`\n\n```\n[[scd2]]\n```\n")
    assert "/term/" not in out


# ---------------------------------------------------------------- code ref resolver
def test_resolve_python_symbols():
    p = "src/commissions_pipeline/utils/delta_helpers.py"
    assert resolve(REPO_ROOT, p, "scd2_merge").line == 110
    assert resolve(REPO_ROOT, p, "scd2_merge._as_current").line > 110  # nested function
    with pytest.raises(RefError):
        resolve(REPO_ROOT, p, "scd2_merge.nope")


def test_resolve_yaml_key_paths_and_list_items():
    assert resolve(REPO_ROOT, "databricks.yml", "bundle.name").line > 1
    assert resolve(REPO_ROOT, "databricks.yml", "targets.dev.mode").line > 1
    with pytest.raises(RefError):
        resolve(REPO_ROOT, "databricks.yml", "targets.dev.nope")


def test_resolve_text_anchor_and_whole_file():
    assert resolve(REPO_ROOT, "sql/dashboard/01_payroll_overview.sql", "SELECT").line >= 1
    assert resolve(REPO_ROOT, "databricks.yml", "@file").line == 1
    with pytest.raises(RefError):
        resolve(REPO_ROOT, "sql/dashboard/01_payroll_overview.sql", "THIS TEXT IS NOT THERE")


@pytest.mark.parametrize("bad", ["../outside.txt", "/etc/passwd", "src"])
def test_resolve_rejects_paths_outside_repo_or_directories(bad):
    with pytest.raises(RefError):
        resolve(REPO_ROOT, bad, "x")


# ---------------------------------------------------------------- search + chunking
def test_search_normalisation_matches_final_letters_niqqud_and_case():
    assert normalize_search("סקד") == normalize_search("סקד")
    assert normalize_search("מָפְתֵּחַ") == normalize_search("מפתח")
    assert normalize_search("ממד ם") == "ממד מ"
    assert normalize_search("Auto_Loader, SCD-2!") == "auto loader scd 2"


def test_write_area_splits_into_chunks_of_at_most_100kb(tmp_path):
    items = [{"id": f"t{i:04d}", "text": "א" * 900} for i in range(400)]  # ~1.8 KB each in UTF-8
    entry = write_area(tmp_path, "glossary", items)
    assert len(entry["files"]) > 1
    assert all(f["bytes"] <= CHUNK_LIMIT for f in entry["files"])
    assert sorted(entry["lookup"]) == sorted(i["id"] for i in items)
    total = sum(
        len(json.loads((tmp_path / f["name"]).read_text(encoding="utf8"))["items"])
        for f in entry["files"]
    )
    assert total == 400


def test_write_area_rejects_an_item_over_the_limit(tmp_path):
    with pytest.raises(ValueError, match="over the"):
        write_area(tmp_path, "path", [{"id": "huge", "text": "x" * (CHUNK_LIMIT + 10)}])


def test_build_is_deterministic_and_pins_links_to_the_sha(tmp_path):
    c = load_content(EXAMPLES)
    a, b = tmp_path / "a", tmp_path / "b"
    ma, mb = build(c, a, "deadbee"), build(c, b, "deadbee")
    assert ma == mb
    for f in a.rglob("*"):
        if f.is_file():
            assert f.read_bytes() == (b / f.relative_to(a)).read_bytes()
    lesson = json.loads((a / "path-1.json").read_text(encoding="utf8"))["items"][0]
    assert [s["id"] for s in lesson["sections"]] == [
        "field",
        "concept",
        "terms",
        "code",
        "play",
        "why",
        "quiz",
        "bug",
        "architect",
        "exercise",
    ]
    assert all("deadbee" in r["url"] for r in lesson["code_refs"])
    assert len(lesson["quiz"]) == 5
    assert ma["areas"]["glossary"]["count"] == 13 and ma["areas"]["library"]["count"] == 1
    # datasets: one file per dataset in the engines' DatasetSpec shape; inline datasets get the problem id
    assert sorted(ma["areas"]["datasets"]["lookup"]) == ["payments", "sql-018"]
    ds = json.loads((a / "datasets" / "payments.json").read_text(encoding="utf8"))
    assert ds["name"] == "payments" and ds["tables"]["fact_payments_raw"]["columns"][0] == {
        "name": "payment_id",
        "type": "TEXT",
    }
    probs = {
        p["id"]: p for p in json.loads((a / "problems-1.json").read_text(encoding="utf8"))["items"]
    }
    assert probs["sql-018"]["dataset"] == "sql-018" and "inline_dataset" not in probs["sql-018"]
    assert probs["sql-017"]["engine"] == "sqlite" and probs["sql-018"]["engine"] == "duckdb"


def test_build_refuses_invalid_content(tmp_path, capsys):
    from tools.course_ci.cli import main
    import shutil

    bad = tmp_path / "bad"
    shutil.copytree(EXAMPLES, bad)
    (bad / "modules/m05/m05-l3.md").write_text("no front matter", encoding="utf8")
    assert main(["build", "--root", str(bad), "--out", str(tmp_path / "out")]) == 1
    assert not (tmp_path / "out" / "manifest.json").exists()


def test_cli_validate_exit_codes(tmp_path):
    from tools.course_ci.cli import main

    assert main(["validate", "--root", str(EXAMPLES)]) == 0
    assert main(["validate", "--root", str(EXAMPLES), "--strict"]) == 1  # coverage warning
    assert main(["validate", "--root", str(EXAMPLES), "--enforce-coverage"]) == 1
