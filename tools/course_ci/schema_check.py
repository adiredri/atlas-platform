"""Check 1: every document matches its JSON Schema, and the files agree with each other
(file name = id, lessons listed in module.yaml exist, quiz file exists and points back)."""

from __future__ import annotations

from .common import Content, schema_errors


def check(c: Content) -> None:
    for mid, d in c.modules.items():
        for e in schema_errors("module", d.data):
            c.error("schema", d.path, e)
        if isinstance(d.data, dict):
            if d.data.get("id") != d.path.parent.name:
                c.error(
                    "schema",
                    d.path,
                    f"module id {d.data.get('id')!r} must equal its folder name {d.path.parent.name!r}",
                )
            listed = d.data.get("lessons") or []
            for lid in listed:
                if lid not in c.lessons:
                    c.error(
                        "schema",
                        d.path,
                        f"lists lesson {lid} but {lid}.md does not exist in the folder",
                    )
            for lid, les in c.lessons.items():
                if les.path.parent == d.path.parent and lid not in listed:
                    c.error("schema", les.path, f"lesson {lid} is not listed in {c.rel(d.path)}")

    for lid, les in c.lessons.items():
        for e in schema_errors("lesson", les.front):
            c.error("schema", les.path, e)
        f = les.front
        if les.path.stem != f.get("id"):
            c.error("schema", les.path, f"file name must be <id>.md (id is {f.get('id')!r})")
        if f.get("module") != les.path.parent.name:
            c.error(
                "schema",
                les.path,
                f"module {f.get('module')!r} must equal its folder {les.path.parent.name!r}",
            )
        if f.get("module") in c.modules:
            listed = c.modules[f["module"]].data.get("lessons") or []
            if lid in listed and isinstance(f.get("order"), int):
                prev = [
                    c.lessons[x].front.get("order")
                    for x in listed[: listed.index(lid)]
                    if x in c.lessons
                ]
                prev = [o for o in prev if isinstance(o, int)]
                if prev and f["order"] <= max(prev):
                    c.error(
                        "schema",
                        les.path,
                        f"order {f['order']} must be greater than the order of the lessons listed before it in module.yaml",
                    )
        elif f.get("module"):
            c.error("schema", les.path, f"module {f['module']} has no module.yaml")
        # quiz file
        qrel = f.get("quiz")
        if isinstance(qrel, str):
            qpath = (les.path.parent / qrel).resolve()
            q = c.quizzes.get(qpath)
            if q is None:
                c.error("schema", les.path, f"quiz file {qrel} not found")
            else:
                for e in schema_errors("quiz", q.data):
                    c.error("schema", q.path, e)
                if isinstance(q.data, dict) and q.data.get("lesson") != lid:
                    c.error(
                        "schema",
                        q.path,
                        f"quiz.lesson is {q.data.get('lesson')!r}, expected {lid!r}",
                    )
        if f.get("status") == "ready" and not isinstance(f.get("verified"), str):
            c.error("schema", les.path, "a ready lesson needs a verified date")

    for tid, d in c.terms.items():
        for e in schema_errors("term", d.data):
            c.error("schema", d.path, e)
        if isinstance(d.data, dict) and d.path.stem != d.data.get("id"):
            c.error("schema", d.path, f"file name must be <id>.yaml (id is {d.data.get('id')!r})")

    for pid, d in c.problems.items():
        for e in schema_errors("problem", d.data):
            c.error("schema", d.path, e)
        if isinstance(d.data, dict):
            if d.path.stem != d.data.get("id"):
                c.error(
                    "schema", d.path, f"file name must be <id>.yaml (id is {d.data.get('id')!r})"
                )
            lang_dir = {"sql": "sql", "python": "python", "design": "design"}.get(
                d.data.get("lang")
            )
            if lang_dir and d.path.parent.name != lang_dir:
                c.error(
                    "schema",
                    d.path,
                    f"lang {d.data.get('lang')} problems live in problems/{lang_dir}/",
                )
            prefix = {"sql": "sql-", "python": "py-", "design": "design-"}.get(d.data.get("lang"))
            if prefix and not str(d.data.get("id", "")).startswith(prefix):
                c.error(
                    "schema",
                    d.path,
                    f"id of a {d.data.get('lang')} problem must start with {prefix}",
                )

    for tid, d in c.tables.items():
        for e in schema_errors("table", d.data):
            c.error("schema", d.path, e)
