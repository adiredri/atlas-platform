"""Check 8: organisation, business and English content (WS-O).

  course/org/divisions.yaml      the divisions of the org map (id, he, en, summary)
  course/org/roles/<id>.yaml     one card per role                       (org-role.schema.json)
  course/org/meetings/<id>.yaml  one entry per meeting type              (org-meeting.schema.json)
  course/org/documents/<id>.yaml one entry per document type             (org-document.schema.json)
  course/org/journey.yaml        the "how a data request travels" steps
  course/templates/<id>.md       downloadable Markdown templates (front matter + body)
  course/english/*.yaml          level check, pronunciation list, false friends, tutor scenarios

Cross-checks: ids match file names, every link (division, works_with, term, document, template,
repo_ref, lesson) resolves, every role of the journey exists, and every template is rendered by the
safe renderer without a bidi or raw-HTML problem.
"""

from __future__ import annotations

import re
from typing import Any, Iterator

from .code_refs import RefError, resolve
from .common import Content, schema_errors
from .iso import unisolated_runs
from .render import RenderContext, render_markdown

KEBAB = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
HEB = re.compile(r"[א-ת]")
SKILLS = {"reading", "vocabulary", "listening", "writing"}
LEVELS = {"simple", "normal", "advanced"}


def hebrew_strings(obj: Any) -> Iterator[str]:
    """Every string leaf that contains a Hebrew letter (for the bidi lint)."""
    if isinstance(obj, str):
        if HEB.search(obj):
            yield obj
    elif isinstance(obj, dict):
        for v in obj.values():
            yield from hebrew_strings(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from hebrew_strings(v)


def org_docs(c: Content):
    """(path, data) of every org/english document, for the bidi lint."""
    for d in (c.org_divisions, c.org_journey, c.org_people):
        if d is not None:
            yield d.path, d.data
    for store in (c.org_roles, c.org_meetings, c.org_documents, c.english):
        for d in store.values():
            yield d.path, d.data


def _ref(c: Content, where, ref: Any) -> None:
    if isinstance(ref, dict) and "path" in ref and "symbol" in ref:
        try:
            resolve(c.repo, ref["path"], ref["symbol"])
        except RefError as e:
            c.error("org", where, str(e))


def _check_cards(c: Content) -> None:
    divisions: dict[str, dict] = {}
    if c.org_divisions is not None:
        data = c.org_divisions.data
        if not isinstance(data, list):
            c.error("org", c.org_divisions.path, "divisions.yaml must be a list")
        else:
            for dv in data:
                if not isinstance(dv, dict) or not {"id", "he", "en", "summary"} <= set(dv):
                    c.error("org", c.org_divisions.path, "each division needs id, he, en, summary")
                    continue
                divisions[str(dv["id"])] = dv
    for rid, d in c.org_roles.items():
        for e in schema_errors("org-role", d.data):
            c.error("org", d.path, e)
        if not isinstance(d.data, dict):
            continue
        r = d.data
        if d.path.stem != r.get("id"):
            c.error("org", d.path, f"file name must be <id>.yaml (id is {r.get('id')!r})")
        if divisions and r.get("division") not in divisions:
            c.error("org", d.path, f"division {r.get('division')!r} is not in divisions.yaml")
        for w in r.get("works_with") or []:
            if w not in c.org_roles:
                c.error("org", d.path, f"works_with: {w!r} is not a role")
            if w == rid:
                c.error("org", d.path, "works_with lists the role itself")
        t = r.get("term")
        if t and c.terms and t not in c.terms:
            c.error("org", d.path, f"term {t!r} is not in the glossary")
    used = {
        r.get("division") for r in (d.data for d in c.org_roles.values()) if isinstance(r, dict)
    }
    for dv in divisions:
        if dv not in used:
            c.warn("org", c.org_divisions.path, f"division {dv!r} has no roles")  # type: ignore[union-attr]

    for mid, d in c.org_meetings.items():
        for e in schema_errors("org-meeting", d.data):
            c.error("org", d.path, e)
        if not isinstance(d.data, dict):
            continue
        if d.path.stem != d.data.get("id"):
            c.error("org", d.path, f"file name must be <id>.yaml (id is {d.data.get('id')!r})")
        for doc in d.data.get("documents") or []:
            if doc not in c.org_documents:
                c.error("org", d.path, f"documents: {doc!r} is not a document type")
        _ref(c, d.path, d.data.get("repo_ref"))

    for did, d in c.org_documents.items():
        for e in schema_errors("org-document", d.data):
            c.error("org", d.path, e)
        if not isinstance(d.data, dict):
            continue
        if d.path.stem != d.data.get("id"):
            c.error("org", d.path, f"file name must be <id>.yaml (id is {d.data.get('id')!r})")
        tpl = d.data.get("template")
        if tpl and tpl not in c.templates:
            c.error("org", d.path, f"template {tpl!r} has no file course/templates/{tpl}.md")
        _ref(c, d.path, d.data.get("repo_ref"))

    if c.org_journey is not None:
        j = c.org_journey.data
        steps = j.get("steps") if isinstance(j, dict) else None
        if not isinstance(steps, list) or len(steps) < 5:
            c.error("org", c.org_journey.path, "journey.yaml needs `steps` with at least 5 steps")
        else:
            for i, s in enumerate(steps, 1):
                if not isinstance(s, dict) or not {"title", "text", "roles"} <= set(s):
                    c.error("org", c.org_journey.path, f"step {i} needs title, text and roles")
                    continue
                for rid in s["roles"]:
                    if rid not in c.org_roles:
                        c.error("org", c.org_journey.path, f"step {i}: {rid!r} is not a role")
                for key, store in (("meeting", c.org_meetings), ("document", c.org_documents)):
                    if s.get(key) and s[key] not in store:
                        c.error("org", c.org_journey.path, f"step {i}: {key} {s[key]!r} unknown")
    if c.org_roles and c.org_divisions is None:
        c.error("org", c.root / "org", "roles exist but org/divisions.yaml is missing")


def _check_people(c: Content) -> None:
    """people.yaml: invented characters on the org chart. One tree, every role staffed, one learner."""
    if c.org_people is None:
        if c.org_roles:
            c.warn("org", c.root / "org", "org/people.yaml is missing: the org chart has no people")
        return
    d = c.org_people
    data = d.data
    if not isinstance(data, list) or not data:
        c.error("org", d.path, "people.yaml must be a non-empty list")
        return
    ids: dict[str, dict] = {}
    for p in data:
        if not isinstance(p, dict) or not {"id", "name_he", "role", "reports_to", "bio_he"} <= set(
            p
        ):
            c.error("org", d.path, f"person needs id, name_he, role, reports_to, bio_he: {p!r:.80}")
            continue
        if not re.fullmatch(r"[a-z][a-z0-9-]*", str(p["id"])):
            c.error("org", d.path, f"person id {p['id']!r} must be kebab-case")
        if p["id"] in ids:
            c.error("org", d.path, f"duplicate person id {p['id']}")
        ids[p["id"]] = p
        if not HEB.search(str(p["name_he"])) or not HEB.search(str(p["bio_he"])):
            c.error("org", d.path, f"{p['id']}: name_he and bio_he must be Hebrew")
        if p["role"] not in c.org_roles:
            c.error("org", d.path, f"{p['id']}: role {p['role']!r} is not a role card")
        port = p.get("portrait")
        if port and not (c.repo / "site/public/org/portraits" / str(port)).is_file():
            c.error(
                "org", d.path, f"{p['id']}: portrait {port!r} is not in site/public/org/portraits"
            )
    roots = [p for p in ids.values() if p["reports_to"] is None]
    if len(roots) != 1:
        c.error("org", d.path, f"the chart needs exactly one top person (found {len(roots)})")
    for p in ids.values():
        boss = p["reports_to"]
        if boss is not None and boss not in ids:
            c.error("org", d.path, f"{p['id']}: reports_to {boss!r} is not a person")
        for o in p.get("dotted_to") or []:
            if o not in ids:
                c.error("org", d.path, f"{p['id']}: dotted_to {o!r} is not a person")
        # no cycles: walk up at most len(ids) steps
        seen, cur = set(), p["id"]
        while cur is not None and cur in ids:
            if cur in seen:
                c.error("org", d.path, f"{p['id']}: reporting line has a cycle")
                break
            seen.add(cur)
            cur = ids[cur]["reports_to"]
    learners = [p for p in ids.values() if p.get("learner")]
    if len(learners) != 1 or learners[0]["role"] != "ceo":
        c.error("org", d.path, "exactly one person has `learner: true`, and they are the CEO")
    for rid in c.org_roles:
        if not any(p["role"] == rid for p in ids.values()):
            c.error("org", d.path, f"role {rid!r} has no person on the chart")


def _check_templates(c: Content) -> None:
    from .bidi import _source_rules  # local import: bidi imports this module's helpers

    names = {
        tid: str(d.data.get("en", tid)) for tid, d in c.terms.items() if isinstance(d.data, dict)
    }
    for tid, t in c.templates.items():
        f = t.front
        extra = set(f) - {"id", "title_he", "title_en", "document", "purpose"}
        if extra:
            c.error("org", t.path, f"unknown front matter keys: {', '.join(sorted(extra))}")
        for k in ("id", "title_he", "title_en", "purpose"):
            if not isinstance(f.get(k), str) or not f[k].strip():
                c.error("org", t.path, f"front matter needs {k}")
        if t.path.stem != f.get("id"):
            c.error("org", t.path, f"file name must be <id>.md (id is {f.get('id')!r})")
        if isinstance(f.get("id"), str) and not KEBAB.match(f["id"]):
            c.error("org", t.path, "template id must be kebab-case ASCII")
        if f.get("document") and f["document"] not in c.org_documents:
            c.error("org", t.path, f"document {f['document']!r} is not a document type")
        if not HEB.search(str(f.get("title_he", ""))):
            c.error("org", t.path, "title_he must be Hebrew")
        if len(t.body.strip()) < 200:
            c.error("org", t.path, "template body is too short to be useful")
        _source_rules(c, c.rel(t.path), t.body)
        left = unisolated_runs(
            render_markdown(t.body, RenderContext(term_names=names, repo_root=c.repo))
        )
        if left:
            c.error(
                "org",
                c.rel(t.path),
                f"after rendering, Latin text is not isolated: {', '.join(sorted(set(left))[:5])}",
            )


def _check_english(c: Content) -> None:
    for name, d in c.english.items():
        data = d.data
        if name == "level-check":
            qs = data.get("questions") if isinstance(data, dict) else None
            if not isinstance(qs, list) or len(qs) < 10:
                c.error("org", d.path, "level-check.yaml needs `questions` (at least 10)")
                continue
            ids = set()
            for q in qs:
                if not isinstance(q, dict) or q.get("skill") not in SKILLS:
                    c.error("org", d.path, f"question needs a skill in {sorted(SKILLS)}: {q!r:.80}")
                    continue
                if q["id"] in ids:
                    c.error("org", d.path, f"duplicate question id {q['id']}")
                ids.add(q["id"])
                if q["skill"] == "writing":
                    if not q.get("prompt") or not q.get("rubric"):
                        c.error("org", d.path, f"{q['id']}: a writing task needs prompt and rubric")
                    continue
                opts = q.get("options") or []
                if len(opts) < 3 or sum(1 for o in opts if o.get("correct") is True) != 1:
                    c.error("org", d.path, f"{q['id']}: 3+ options and exactly one correct")
                if any(len(str(o.get("explain", ""))) < 8 for o in opts):
                    c.error("org", d.path, f"{q['id']}: every option needs an explanation")
                if q["skill"] == "listening" and not q.get("say"):
                    c.error("org", d.path, f"{q['id']}: a listening item needs `say`")
        elif name == "pronunciation":
            items = data.get("items") if isinstance(data, dict) else None
            if not isinstance(items, list) or len(items) < 20:
                c.error("org", d.path, "pronunciation.yaml needs `items` (at least 20)")
                continue
            seen = set()
            for it in items:
                if not isinstance(it, dict) or not {"id", "word", "say_he", "note"} <= set(it):
                    c.error("org", d.path, f"item needs id, word, say_he, note: {it!r:.80}")
                    continue
                if it["id"] in seen:
                    c.error("org", d.path, f"duplicate id {it['id']}")
                seen.add(it["id"])
                if it.get("term") and c.terms and it["term"] not in c.terms:
                    c.error(
                        "org", d.path, f"{it['id']}: term {it['term']!r} is not in the glossary"
                    )
        elif name == "false-friends":
            items = data.get("items") if isinstance(data, dict) else None
            if not isinstance(items, list) or len(items) < 8:
                c.error("org", d.path, "false-friends.yaml needs `items` (at least 8)")
                continue
            for it in items:
                if not isinstance(it, dict) or not {
                    "id",
                    "trap",
                    "en",
                    "meaning",
                    "example",
                } <= set(it):
                    c.error("org", d.path, f"item needs id, trap, en, meaning, example: {it!r:.80}")
        elif name == "scenarios":
            items = data.get("items") if isinstance(data, dict) else None
            if not isinstance(items, list) or len(items) < 4:
                c.error("org", d.path, "scenarios.yaml needs `items` (at least 4)")
                continue
            for it in items:
                need = {
                    "id",
                    "title_he",
                    "persona",
                    "setup_he",
                    "opener",
                    "goals",
                    "rubric",
                    "levels",
                }
                if not isinstance(it, dict) or not need <= set(it):
                    c.error("org", d.path, f"scenario needs {sorted(need)}: {it!r:.80}")
                    continue
                if set(it["levels"]) != LEVELS:
                    c.error("org", d.path, f"{it['id']}: levels must be {sorted(LEVELS)}")
                if it.get("meeting") and it["meeting"] not in c.org_meetings:
                    c.error("org", d.path, f"{it['id']}: meeting {it['meeting']!r} unknown")
        else:
            c.warn("org", d.path, f"unknown english file {name}.yaml (not published)")


def _check_lesson_english(c: Content) -> None:
    for lid, les in c.lessons.items():
        for it in les.front.get("english") or []:
            if isinstance(it, dict) and it.get("repo_ref"):
                path, _, sym = str(it["repo_ref"]).partition("#")
                _ref(c, les.path, {"path": path, "symbol": sym})


def check(c: Content) -> None:
    _check_cards(c)
    _check_templates(c)
    _check_people(c)
    _check_english(c)
    _check_lesson_english(c)
