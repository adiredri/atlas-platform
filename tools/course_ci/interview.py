"""Check 8: the interview room and role tracks (course/interview/, course/roles/roles.yaml).

  * roles.yaml: schema; unique skill and role ids; every role weights every module that has a skill, and gives
    `extra` weights for the skills that belong to no module
  * rounds.yaml: schema; every role has a depth; skills exist
  * questions/<round>.yaml: schema per item; file name = round id; unique ids; skills, terms, lessons, ADRs,
    code refs and roles all resolve
  * stories.yaml: schema; skills, ADRs and code refs resolve
Content that is absent (course/examples has none) is skipped.
"""

from __future__ import annotations

from typing import Any

from jsonschema import Draft202012Validator

from .code_refs import RefError, resolve
from .common import Content, Doc, build_registry, schema_errors

_VALIDATORS: dict[str, Draft202012Validator] = {}


def _defs_errors(name: str, doc: Any, limit: int = 8) -> list[str]:
    """Validate against one definition of interview.schema.json ('rounds', 'questions' or 'stories')."""
    if name not in _VALIDATORS:
        _VALIDATORS[name] = Draft202012Validator(
            {"$ref": f"interview.schema.json#/$defs/{name}"}, registry=build_registry()
        )
    errs = sorted(_VALIDATORS[name].iter_errors(doc), key=lambda e: list(map(str, e.absolute_path)))
    out = []
    for e in errs[:limit]:
        loc = "/".join(str(p) for p in e.absolute_path) or "(root)"
        out.append(f"{loc}: {e.message[:300]}")
    if len(errs) > limit:
        out.append(f"... and {len(errs) - limit} more schema errors")
    return out


def role_ids(c: Content) -> set[str]:
    d = c.roles_doc.data if c.roles_doc else None
    return {r["id"] for r in (d or {}).get("roles", []) if isinstance(r, dict) and "id" in r}


def skill_ids(c: Content) -> set[str]:
    d = c.roles_doc.data if c.roles_doc else None
    return {s["id"] for s in (d or {}).get("skills", []) if isinstance(s, dict) and "id" in s}


def _check_roles(c: Content) -> None:
    doc = c.roles_doc
    if not doc:
        return
    for e in schema_errors("roles", doc.data):
        c.error("interview", doc.path, e)
    if not isinstance(doc.data, dict):
        return
    seen: set[str] = set()
    for s in doc.data.get("skills", []):
        if isinstance(s, dict):
            if s.get("id") in seen:
                c.error("interview", doc.path, f"duplicate skill id {s.get('id')}")
            seen.add(s.get("id"))
    module_skills = {s["module"]: s["id"] for s in doc.data.get("skills", []) if isinstance(s, dict) and s.get("module")}
    free_skills = [s["id"] for s in doc.data.get("skills", []) if isinstance(s, dict) and not s.get("module")]
    rseen: set[str] = set()
    for r in doc.data.get("roles", []):
        if not isinstance(r, dict):
            continue
        if r.get("id") in rseen:
            c.error("interview", doc.path, f"duplicate role id {r.get('id')}")
        rseen.add(r.get("id"))
        for m, sk in module_skills.items():
            if m not in (r.get("modules") or {}):
                c.error("interview", doc.path, f"role {r.get('id')} has no weight for module {m} (skill {sk})")
        for sk in free_skills:
            if sk not in (r.get("extra") or {}):
                c.error("interview", doc.path, f"role {r.get('id')} has no `extra` weight for skill {sk}")
        for sk in (r.get("extra") or {}):
            if sk not in seen:
                c.error("interview", doc.path, f"role {r.get('id')}: extra skill {sk!r} is not in skills")
    extra_modules: dict[str, str] = {}
    for s in doc.data.get("skills", []):
        if isinstance(s, dict):
            for m in s.get("modules") or []:
                if m in module_skills or m in extra_modules:
                    c.error("interview", doc.path, f"module {m} belongs to more than one skill (skill {s.get('id')})")
                extra_modules[m] = s.get("id")
    if c.modules:
        for s in doc.data.get("skills", []):
            if isinstance(s, dict):
                for m in [s.get("module"), *(s.get("modules") or [])]:
                    if m and m not in c.modules:
                        c.error("interview", doc.path, f"skill {s.get('id')} points to module {m}, which does not exist")
    for m in c.modules:
        if m not in module_skills and m not in extra_modules:
            c.warn("interview", doc.path, f"module {m} has no skill in roles.yaml; its lessons will not move any meter")


def _refs(c: Content, doc: Doc, item: dict, label: str, skills: set[str]) -> None:
    for sk in item.get("skills") or []:
        if skills and sk not in skills:
            c.error("interview", doc.path, f"{label}: unknown skill {sk!r}")
    for t in item.get("terms") or []:
        if c.terms and t not in c.terms:
            c.error("interview", doc.path, f"{label}: unknown term {t!r}")
    for lid in item.get("lessons") or []:
        if c.lessons and lid not in c.lessons:
            c.error("interview", doc.path, f"{label}: unknown lesson {lid!r}")
    for n in item.get("adr") or []:
        if not list((c.repo / "docs" / "adr").glob(f"{n}-*.md")):
            c.error("interview", doc.path, f"{label}: adr {n} has no docs/adr/{n}-*.md")
    for ref in item.get("code_refs") or []:
        try:
            resolve(c.repo, ref["path"], ref["symbol"])
        except RefError as e:
            c.error("interview", doc.path, f"{label}: {e}")


def check(c: Content) -> None:
    _check_roles(c)
    roles, skills = role_ids(c), skill_ids(c)
    rounds: set[str] = set()
    if c.rounds_doc:
        d = c.rounds_doc
        for e in _defs_errors("rounds", d.data):
            c.error("interview", d.path, e)
        for r in d.data if isinstance(d.data, list) else []:
            if not isinstance(r, dict):
                continue
            if r.get("id") in rounds:
                c.error("interview", d.path, f"duplicate round id {r.get('id')}")
            rounds.add(r.get("id"))
            for sk in r.get("skills") or []:
                if skills and sk not in skills:
                    c.error("interview", d.path, f"round {r.get('id')}: unknown skill {sk!r}")
            for role in roles:
                if role not in (r.get("depth") or {}):
                    c.error("interview", d.path, f"round {r.get('id')}: no depth for role {role}")
            for role in r.get("depth") or {}:
                if roles and role not in roles:
                    c.error("interview", d.path, f"round {r.get('id')}: depth for unknown role {role!r}")
    for path, d in c.question_files.items():
        for e in _defs_errors("questions", d.data):
            c.error("interview", path, e)
        for item in d.data if isinstance(d.data, list) else []:
            if not isinstance(item, dict):
                continue
            qid = item.get("id", "?")
            if item.get("round") != path.stem:
                c.error("interview", path, f"{qid}: round {item.get('round')!r} must equal the file name {path.stem!r}")
            if rounds and item.get("round") not in rounds:
                c.error("interview", path, f"{qid}: round {item.get('round')!r} is not in rounds.yaml")
            for role in item.get("roles") or []:
                if roles and role not in roles:
                    c.error("interview", path, f"{qid}: unknown role {role!r}")
            _refs(c, d, item, qid, skills)
    if c.stories_doc:
        d = c.stories_doc
        for e in _defs_errors("stories", d.data):
            c.error("interview", d.path, e)
        if isinstance(d.data, dict):
            for s in d.data.get("stories", []):
                if isinstance(s, dict):
                    _refs(c, d, s, f"story {s.get('id')}", skills)
