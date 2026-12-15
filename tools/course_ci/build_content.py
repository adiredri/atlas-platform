"""Compile course/ into chunked JSON for the site.

Output (site/public/content/), every file <= 100 KB so the site can fetch() it by relative path:
  manifest.json            commit, and per area the chunk files (name, bytes, hash) + id -> file lookup
  modules-N.json           modules with their lesson index
  path-N.json              lessons: front matter + the 10 sections as safe HTML + quiz + code links
  glossary-N.json          terms (all fields) ; glossary domains are in manifest.json["domains"]
  library-N.json           extended entries as HTML (terms with `long`)
  problems-N.json          arena problems (inline datasets moved out, `dataset: <name>` instead)
  datasets/<name>.json     SQL datasets in the engines' DatasetSpec shape, one file each
  hub-N.json               project hub table cards
  org-N.json               org map: divisions, roles, people, meetings, document types, the request journey
                           (item ids are `<kind>:<id>`, e.g. `role:ceo`, `person:adir`, `journey`)
  templates-N.json         downloadable document templates: raw Markdown plus safe HTML
  english-N.json           level check, pronunciation list, false friends, tutor role-play scenarios
  interview-N.json         interview question bank (course/interview/questions)
  interview-meta-N.json    two items: {id: rounds} and {id: stories} (pitch, STAR stories, known limits)
  progress-index-N.json    one item per module {id: idx-<module>, lessons}: per lesson module, terms, repo files, quiz size (for the progress meters)
  roles-N.json             one item {id: roles, roles, skills}: role tracks, weights and the skill taxonomy
  search-N.json            search index (one small record per lesson / term / problem / table)

Markdown goes through the safe renderer (render.py) and iso() bidi isolation. [[terms]] become
links, ref: links become GitHub links pinned to the commit SHA with the resolved line number.
"""

from __future__ import annotations

import hashlib
import json
import re
import subprocess
from pathlib import Path
from typing import Any

from .anatomy import anatomy, split_sections
from .code_refs import resolve
from .common import Content
from .render import REPO_URL, RenderContext, render_markdown

CHUNK_LIMIT = 100_000  # bytes per file
_NIQQUD = re.compile(r"[֑-ׇ]")
_FINALS = str.maketrans("ךםןףץ", "כמנפצ")
_PUNCT = re.compile(r"[^\w֐-׿]+", re.U)


def normalize_search(text: str) -> str:
    """Search normalisation, mirrored by the site: strip niqqud, map final letters to regular
    ones, lower-case, replace punctuation (incl. _ and -) with single spaces."""
    t = _NIQQUD.sub("", text).translate(_FINALS).casefold().replace("_", " ")
    return _PUNCT.sub(" ", t).strip()


def git_sha(repo: Path) -> str:
    try:
        return subprocess.run(
            ["git", "-C", str(repo), "rev-parse", "HEAD"],
            capture_output=True,
            text=True,
            check=True,
        ).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return "main"


def _dump(obj: Any) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"), sort_keys=True)


def write_area(out: Path, name: str, items: list[dict], key: str = "id") -> dict:
    """Pack items into files of at most CHUNK_LIMIT bytes. Returns the manifest entry."""
    chunks: list[list[dict]] = [[]]
    size = len('{"area":"","items":[]}') + len(name)
    for it in items:
        n = len(_dump(it).encode("utf8")) + 1
        if n > CHUNK_LIMIT - 200:
            raise ValueError(
                f"{name}: item {it.get(key)} is {n} bytes, over the {CHUNK_LIMIT} byte chunk limit; split it"
            )
        if chunks[-1] and size + n > CHUNK_LIMIT:
            chunks.append([])
            size = len('{"area":"","items":[]}') + len(name)
        chunks[-1].append(it)
        size += n
    files, lookup = [], {}
    for i, ch in enumerate(c for c in chunks if c):
        fname = f"{name}-{i + 1}.json"
        data = _dump({"area": name, "items": ch}).encode("utf8")
        (out / fname).write_bytes(data)
        files.append(
            {"name": fname, "bytes": len(data), "hash": hashlib.sha1(data).hexdigest()[:10]}
        )  # noqa: S324
        for it in ch:
            lookup[str(it[key])] = fname
    return {"count": len(items), "files": files, "lookup": lookup}


def _ctx(c: Content, front: dict | None, sha: str) -> RenderContext:
    names = {
        tid: str(d.data.get("en", tid)) for tid, d in c.terms.items() if isinstance(d.data, dict)
    }
    return RenderContext(
        term_names=names, code_refs=(front or {}).get("code_refs") or [], repo_root=c.repo, sha=sha
    )


def build_lessons(c: Content, sha: str) -> list[dict]:
    spec = anatomy()
    items = []
    for n, lid in enumerate(c.path_order()):
        les = c.lessons[lid]
        f = les.front
        ctx = _ctx(c, f, sha)
        by_heading = {h: t for h, t, _ in split_sections(les.body)}
        sections = [
            {
                "id": s["id"],
                "heading": s["heading"],
                "html": render_markdown(by_heading.get(s["heading"], ""), ctx),
            }
            for s in spec
        ]
        refs = []
        for r in f.get("code_refs") or []:
            res = resolve(c.repo, r["path"], r["symbol"])
            refs.append(
                {**r, "line": res.line, "url": f"{REPO_URL}/blob/{sha}/{res.path}#L{res.line}"}
            )
        quiz = c.quizzes[(les.path.parent / f["quiz"]).resolve()].data
        items.append(
            {
                **{
                    k: f[k]
                    for k in (
                        "id",
                        "module",
                        "order",
                        "title_he",
                        "title_en",
                        "minutes",
                        "level",
                        "terms",
                        "prereq_terms",
                        "adr",
                        "roles",
                        "exercise",
                        "interview",
                        "bug_hunt",
                        "verified",
                        "status",
                    )
                    if k in f
                },
                "widget": f.get("widget"),
                "path_index": n,
                "code_refs": refs,
                "sections": sections,
                "quiz": quiz["questions"],
            }
        )
    return items


def build_modules(c: Content) -> list[dict]:
    mods = []
    for mid, d in sorted(c.modules.items(), key=lambda kv: kv[1].data.get("order", 0)):
        lessons = []
        for lid in d.data.get("lessons") or []:
            if lid in c.lessons:
                f = c.lessons[lid].front
                lessons.append(
                    {
                        k: f.get(k)
                        for k in (
                            "id",
                            "order",
                            "title_he",
                            "title_en",
                            "minutes",
                            "level",
                            "status",
                        )
                    }
                )
        mods.append({**d.data, "lesson_index": lessons})
    return mods


def build_glossary(c: Content, sha: str) -> tuple[list[dict], list[dict]]:
    terms, library = [], []
    for tid in sorted(c.terms):
        d = c.terms[tid].data
        terms.append({**d, "has_long": bool(d.get("long"))})
        if d.get("long"):
            md = (c.root / d["long"]).read_text(encoding="utf8")
            library.append({"id": tid, "html": render_markdown(md, _ctx(c, None, sha))})
    return terms, library


def _repo_link(c: Content, ref: Any, sha: str) -> dict | None:
    """A {path, symbol, line, url} link for a `repo_ref` ({path, symbol}) or None."""
    if not isinstance(ref, dict) or "path" not in ref:
        return None
    res = resolve(c.repo, ref["path"], ref.get("symbol", "@file"))
    return {**ref, "line": res.line, "url": f"{REPO_URL}/blob/{sha}/{res.path}#L{res.line}"}


def build_org(c: Content, sha: str) -> list[dict]:
    """Org map content as one flat list; `kind` says what an item is, ids are `<kind>:<id>`."""
    items: list[dict] = []
    if c.org_divisions is not None:
        for i, d in enumerate(c.org_divisions.data):
            items.append(
                {**d, "id": f"division:{d['id']}", "kind": "division", "slug": d["id"], "order": i}
            )
    for rid, d in sorted(c.org_roles.items()):
        items.append({**d.data, "id": f"role:{rid}", "kind": "role", "slug": rid})
    if c.org_people is not None:
        for i, p in enumerate(c.org_people.data):
            items.append(
                {**p, "id": f"person:{p['id']}", "kind": "person", "slug": p["id"], "order": i}
            )
    for mid, d in sorted(c.org_meetings.items()):
        items.append(
            {
                **d.data,
                "id": f"meeting:{mid}",
                "kind": "meeting",
                "slug": mid,
                "repo": _repo_link(c, d.data.get("repo_ref"), sha),
            }
        )
    for did, d in sorted(c.org_documents.items()):
        items.append(
            {
                **d.data,
                "id": f"document:{did}",
                "kind": "document",
                "slug": did,
                "repo": _repo_link(c, d.data.get("repo_ref"), sha),
            }
        )
    if c.org_journey is not None:
        items.append({**c.org_journey.data, "id": "journey", "kind": "journey", "slug": "journey"})
    return items


def build_templates(c: Content, sha: str) -> list[dict]:
    items = []
    for tid, t in sorted(c.templates.items()):
        ctx = RenderContext(term_names={}, code_refs=[], repo_root=c.repo, sha=sha)
        items.append(
            {
                "id": tid,
                "title_he": t.front.get("title_he"),
                "title_en": t.front.get("title_en"),
                "purpose": t.front.get("purpose"),
                "document": t.front.get("document"),
                "md": t.body.lstrip("\n"),
                "html": render_markdown(t.body, ctx),
            }
        )
    return items


def build_english(c: Content) -> list[dict]:
    return [
        {**d.data, "id": name} for name, d in sorted(c.english.items()) if isinstance(d.data, dict)
    ]


def build_interview(c: Content, sha: str = "main") -> tuple[list[dict], list[dict], list[dict]]:
    """(questions, meta items, roles items). One question per item, sorted by round then id.
    `meta` holds {id: rounds} and {id: stories}; `roles` holds one {id: roles} item with roles and skills."""
    questions = []
    for qid in sorted(c.questions, key=lambda i: (c.questions[i].data.get("round", ""), i)):
        q = dict(c.questions[qid].data)
        refs = []
        for r in q.pop("code_refs", None) or []:
            res = resolve(c.repo, r["path"], r["symbol"])
            refs.append({**r, "line": res.line, "url": f"{REPO_URL}/blob/{sha}/{res.path}#L{res.line}"})
        if refs:
            q["code_refs"] = refs
        questions.append(q)
    meta = []
    if c.rounds_doc:
        meta.append({"id": "rounds", "rounds": c.rounds_doc.data})
    if c.stories_doc:
        meta.append({"id": "stories", **c.stories_doc.data})
    roles = [{"id": "roles", **c.roles_doc.data}] if c.roles_doc else []
    return questions, meta, roles


def build_progress_index(lessons: list[dict]) -> list[dict]:
    """One item per module {id: idx-<module>, lessons: [...]} so the progress meters never load full lessons (and the area
    can grow past one 100 KB chunk): per lesson the module, title, minutes, terms, the distinct repo files it links (for
    project readability), the number of quiz questions and the interview question (the text of the spaced-repetition card)."""
    by_module: dict[str, list[dict]] = {}
    for les in lessons:
        by_module.setdefault(les["module"], []).append(
            {
                "id": les["id"],
                "module": les["module"],
                "title_he": les["title_he"],
                "minutes": les["minutes"],
                "terms": les["terms"],
                "files": sorted({r["path"] for r in les.get("code_refs", [])}),
                "questions": len(les["quiz"]),
                "interview_q": les["interview"]["q"],
            }
        )
    return [{"id": f"idx-{m}", "lessons": ls} for m, ls in by_module.items()]


def build_search(c: Content, lessons: list[dict]) -> list[dict]:
    recs = []
    for les in lessons:
        text = " ".join([les["title_he"], les["title_en"], *les["terms"]])
        recs.append(
            {
                "k": "lesson",
                "id": les["id"],
                "t": les["title_he"],
                "e": les["title_en"],
                "n": normalize_search(text),
            }
        )
    for tid, d in c.terms.items():
        t = d.data
        text = " ".join([t["he"], t["en"], t["id"], *t.get("aliases", []), t["short"]])
        recs.append(
            {"k": "term", "id": tid, "t": t["he"], "e": t["en"], "n": normalize_search(text)}
        )
    for pid, d in c.problems.items():
        p = d.data
        recs.append(
            {
                "k": "problem",
                "id": pid,
                "t": p["title_he"],
                "e": "",
                "n": normalize_search(" ".join([p["title_he"], p["id"], *p.get("topics", [])])),
            }
        )
    for qid, d in c.questions.items():
        q = d.data
        recs.append(
            {
                "k": "question",
                "id": qid,
                "t": q["q"],
                "e": q["round"],
                "n": normalize_search(" ".join([q["q"], qid, *q.get("terms", [])])),
            }
        )
    for tid, d in c.tables.items():
        t = d.data
        recs.append(
            {
                "k": "table",
                "id": tid,
                "t": t["name"],
                "e": t["layer"],
                "n": normalize_search(f"{t['name']} {t.get('summary', '')}"),
            }
        )
    return sorted(recs, key=lambda r: (r["k"], r["id"]))


def write_datasets(c: Content, out: Path) -> tuple[dict, list[dict]]:
    """datasets/<name>.json in the site's DatasetSpec shape (one file each; the engines fetch by
    name). Shared datasets come from course/datasets/, a problem's inline_dataset is published as
    datasets/<problem-id>.json. Returns (manifest entry, problems with `dataset` resolved)."""
    ddir = out / "datasets"
    ddir.mkdir(exist_ok=True)
    for old in ddir.glob("*.json"):
        old.unlink()
    specs: dict[str, dict] = {n: dict(d.data) for n, d in c.datasets.items()}
    problems = []
    for pid, d in sorted(c.problems.items()):
        p = dict(d.data)
        if isinstance(p.get("inline_dataset"), dict):
            specs[pid] = {"name": pid, **p.pop("inline_dataset")}
            p["dataset"] = pid
        problems.append(p)
    files, lookup = [], {}
    for name, spec in sorted(specs.items()):
        data = _dump(spec).encode("utf8")
        if len(data) > CHUNK_LIMIT:
            raise ValueError(
                f"dataset {name} is {len(data)} bytes, over the {CHUNK_LIMIT} byte limit; shrink it"
            )
        (ddir / f"{name}.json").write_bytes(data)
        files.append(
            {
                "name": f"datasets/{name}.json",
                "bytes": len(data),
                "hash": hashlib.sha1(data).hexdigest()[:10],
            }
        )  # noqa: S324
        lookup[name] = f"datasets/{name}.json"
    return {"count": len(specs), "files": files, "lookup": lookup}, problems


def build(c: Content, out: Path, sha: str | None = None) -> dict:
    sha = sha or git_sha(c.repo)
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob("*.json"):
        old.unlink()
    datasets_entry, problems = write_datasets(c, out)
    lessons = build_lessons(c, sha)
    terms, library = build_glossary(c, sha)
    iv_questions, iv_meta, iv_roles = build_interview(c, sha)
    areas = {
        "modules": write_area(out, "modules", build_modules(c)),
        "path": write_area(out, "path", lessons),
        "glossary": write_area(out, "glossary", terms),
        "library": write_area(out, "library", library),
        "problems": write_area(out, "problems", problems),
        "datasets": datasets_entry,
        "hub": write_area(out, "hub", [d.data for _, d in sorted(c.tables.items())]),
        "org": write_area(out, "org", build_org(c, sha)),
        "templates": write_area(out, "templates", build_templates(c, sha)),
        "english": write_area(out, "english", build_english(c)),
        "interview": write_area(out, "interview", iv_questions),
        "interview-meta": write_area(out, "interview-meta", iv_meta),
        "roles": write_area(out, "roles", iv_roles),
        "progress-index": write_area(out, "progress-index", build_progress_index(lessons)),
        "search": write_area(out, "search", build_search(c, lessons), key="id"),
    }
    manifest = {
        "version": 1,
        "commit": sha,
        "domains": [c.domains[k] for k in sorted(c.domains)],
        "search_normalize": "strip niqqud U+0591-05C7; final letters ך ם ן ף ץ -> כ מ נ פ צ; casefold; non-word chars (and _) -> single space",
        "areas": areas,
    }
    (out / "manifest.json").write_text(_dump(manifest), encoding="utf8")
    return manifest
