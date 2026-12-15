"""Check 7: bidi lint (spec #bidi). Latin text inside Hebrew text must be isolated, and the build
does that automatically with iso(). The lint makes sure authors do not fight it and that it worked.

Errors:
  * a manual <bdi>, dir= attribute, raw HTML tag or invisible bidi control character in a source
  * a Latin word glued directly to Hebrew letters without a hyphen or space (a typo: 'ב-Spark')
  * after rendering: a Latin run of 2+ letters left outside <bdi>/<code> in a Hebrew text node
"""

from __future__ import annotations

import re
from typing import Iterator

from .common import Content
from .iso import isolate_plain, unisolated_runs
from .markup import BIDI_CONTROLS, RAW_HTML, mask_code
from .render import RenderContext, render_markdown

GLUED = re.compile(r"[א-ת][A-Za-z]|[A-Za-z][א-ת]")


def user_strings(c: Content) -> Iterator[tuple[str, str, str]]:
    """(where, text, kind) for every user-facing string outside lesson bodies. kind: plain | md."""
    for tid, d in c.terms.items():
        if isinstance(d.data, dict):
            yield c.rel(d.path), str(d.data.get("short", "")), "plain"
            yield c.rel(d.path), str(d.data.get("he", "")), "plain"
    for lid, les in c.lessons.items():
        f = les.front
        yield c.rel(les.path), str(f.get("title_he", "")), "plain"
        iv = f.get("interview") or {}
        if isinstance(iv, dict):
            for k in ("q", "model_answer"):
                yield c.rel(les.path), str(iv.get(k, "")), "plain"
            for r in iv.get("rubric") or []:
                yield c.rel(les.path), str(r), "plain"
        bh = f.get("bug_hunt") or {}
        if isinstance(bh, dict):
            yield c.rel(les.path), str(bh.get("explanation", "")), "plain"
        ex = f.get("exercise") or {}
        if isinstance(ex, dict):
            yield c.rel(les.path), str(ex.get("check", "")), "plain"
    for qp, doc in c.quizzes.items():
        if isinstance(doc.data, dict):
            for q in doc.data.get("questions") or []:
                if isinstance(q, dict):
                    yield c.rel(doc.path), str(q.get("q", "")), "plain"
                    for o in q.get("options") or []:
                        if isinstance(o, dict):
                            yield c.rel(doc.path), str(o.get("explain", "")), "plain"
    yield from _interview_strings(c)
    for pid, d in c.problems.items():
        if isinstance(d.data, dict):
            for k in ("title_he", "prompt", "explanation", "interviewer_checks", "spark_note"):
                if d.data.get(k):
                    yield c.rel(d.path), str(d.data[k]), "plain"
            for h in d.data.get("hints") or []:
                yield c.rel(d.path), str(h), "plain"
            for dg in d.data.get("diagnostics") or []:
                if isinstance(dg, dict):
                    yield c.rel(d.path), str(dg.get("message_he", "")), "plain"


def _org_strings(c: Content) -> Iterator[tuple[str, str, str]]:
    from .org import hebrew_strings, org_docs

    for path, data in org_docs(c):
        for text in hebrew_strings(data):
            yield c.rel(path), text, "plain"
    for les in c.lessons.values():
        for it in les.front.get("english") or []:
            if isinstance(it, dict) and isinstance(it.get("he"), str):
                yield c.rel(les.path), it["he"], "plain"


def _interview_strings(c: Content) -> Iterator[tuple[str, str, str]]:
    """Hebrew texts of the interview room and the role tracks."""
    if c.roles_doc and isinstance(c.roles_doc.data, dict):
        w = c.rel(c.roles_doc.path)
        for s in c.roles_doc.data.get("skills", []):
            if isinstance(s, dict):
                yield w, str(s.get("he", "")), "plain"
        for r in c.roles_doc.data.get("roles", []):
            if isinstance(r, dict):
                yield w, str(r.get("summary", "")), "plain"
    if c.rounds_doc and isinstance(c.rounds_doc.data, list):
        w = c.rel(c.rounds_doc.path)
        for r in c.rounds_doc.data:
            if isinstance(r, dict):
                for k in ("he", "practice"):
                    yield w, str(r.get(k, "")), "plain"
    for qid, d in c.questions.items():
        if isinstance(d.data, dict):
            w = c.rel(d.path)
            for k in ("q", "model_answer"):
                yield w, str(d.data.get(k, "")), "plain"
            for r in [*(d.data.get("rubric") or []), *(d.data.get("follow_ups") or [])]:
                yield w, str(r), "plain"
    if c.stories_doc and isinstance(c.stories_doc.data, dict):
        w = c.rel(c.stories_doc.path)
        sd = c.stories_doc.data
        yield w, str((sd.get("pitch") or {}).get("he_notes", "")), "plain"
        for r in (sd.get("pitch") or {}).get("rubric") or []:
            yield w, str(r), "plain"
        for s in sd.get("stories") or []:
            if isinstance(s, dict):
                for k in ("title_he", "situation", "task", "action", "result"):
                    yield w, str(s.get(k, "")), "plain"
        for r in sd.get("limits") or []:
            yield w, str(r), "plain"


def _source_rules(c: Content, where: str, text: str, check_glue: bool = True) -> None:
    masked = mask_code(text)
    if BIDI_CONTROLS.search(masked):
        c.error(
            "bidi",
            where,
            "invisible bidi control character (LRM/RLM/embedding/isolate); the build isolates Latin text automatically",
        )
    m = RAW_HTML.search(masked)
    if m:
        c.error(
            "bidi",
            where,
            f"raw HTML {m.group(0)[:30]!r} is not allowed; the build isolates Latin text and the renderer escapes HTML",
        )
    if check_glue:
        g = GLUED.search(masked)
        if g:
            ctx = masked[max(0, g.start() - 8) : g.end() + 8].replace("\n", " ")
            c.error(
                "bidi",
                where,
                f"Latin letters glued to Hebrew letters near {ctx!r}; use a hyphen (ב-Spark) or a space",
            )


def check(c: Content) -> None:
    names = {
        tid: str(d.data.get("en", tid)) for tid, d in c.terms.items() if isinstance(d.data, dict)
    }
    for lid, les in c.lessons.items():
        where = c.rel(les.path)
        _source_rules(c, where, les.body)
        ctx = RenderContext(
            term_names=names, code_refs=les.front.get("code_refs") or [], repo_root=c.repo
        )
        html = render_markdown(les.body, ctx)
        left = unisolated_runs(html)
        if left:
            c.error(
                "bidi",
                where,
                f"after rendering, Latin text is not isolated: {', '.join(sorted(set(left))[:5])}",
            )
    for tid, d in c.terms.items():
        long = d.data.get("long") if isinstance(d.data, dict) else None
        if isinstance(long, str) and (c.root / long).is_file():
            path = c.root / long
            text = path.read_text(encoding="utf8")
            _source_rules(c, c.rel(path), text)
            left = unisolated_runs(
                render_markdown(text, RenderContext(term_names=names, repo_root=c.repo))
            )
            if left:
                c.error(
                    "bidi",
                    c.rel(path),
                    f"after rendering, Latin text is not isolated: {', '.join(sorted(set(left))[:5])}",
                )
    for where, text, kind in [*user_strings(c), *_org_strings(c)]:
        if not text:
            continue
        _source_rules(c, where, text)
        left = unisolated_runs(f"<p>{isolate_plain(text)}</p>")
        if left:
            c.error(
                "bidi",
                where,
                f"after isolation, Latin text is not isolated: {', '.join(sorted(set(left))[:5])}",
            )
