"""Shared loading code: content discovery, YAML/front matter parsing, schema registry, findings."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterable

import yaml
from jsonschema import Draft202012Validator
from referencing import Registry, Resource
from referencing.jsonschema import DRAFT202012

REPO_ROOT = Path(__file__).resolve().parents[2]
SCHEMA_DIR = REPO_ROOT / "course" / "schema"

ERROR, WARN = "error", "warn"


@dataclass(frozen=True)
class Finding:
    severity: str  # "error" | "warn"
    check: str
    where: str  # file path (relative to the repo root) plus optional position
    message: str

    def __str__(self) -> str:
        return f"[{self.severity.upper():5}] {self.check}: {self.where}: {self.message}"


class _Loader(yaml.SafeLoader):
    """SafeLoader that keeps unquoted dates (2026-12-15) as strings, so `verified:` always
    arrives as a string and the schema pattern is what judges it."""


_Loader.yaml_implicit_resolvers = {
    key: [(tag, rx) for tag, rx in resolvers if tag != "tag:yaml.org,2002:timestamp"]
    for key, resolvers in yaml.SafeLoader.yaml_implicit_resolvers.items()
}


def load_yaml_text(text: str) -> Any:
    return yaml.load(text, Loader=_Loader)  # noqa: S506 - safe loader subclass


_FM = re.compile(r"\A---[ \t]*\n(.*?)\n---[ \t]*(?:\n|\Z)", re.S)


def split_front_matter(text: str) -> tuple[dict | None, str, int]:
    """Return (front_matter, body, body_first_line_number). front_matter is None if absent."""
    m = _FM.match(text)
    if not m:
        return None, text, 1
    fm = load_yaml_text(m.group(1))
    body = text[m.end() :]
    return fm, body, text[: m.end()].count("\n") + 1


def build_registry() -> Registry:
    registry: Registry = Registry()
    for p in sorted(SCHEMA_DIR.glob("*.schema.json")):
        doc = json.loads(p.read_text(encoding="utf8"))
        registry = registry.with_resource(
            doc["$id"], Resource.from_contents(doc, default_specification=DRAFT202012)
        )
    return registry


_REGISTRY: Registry | None = None
_VALIDATORS: dict[str, Draft202012Validator] = {}


def validator_for(name: str) -> Draft202012Validator:
    global _REGISTRY
    if _REGISTRY is None:
        _REGISTRY = build_registry()
    if name not in _VALIDATORS:
        schema = json.loads((SCHEMA_DIR / f"{name}.schema.json").read_text(encoding="utf8"))
        _VALIDATORS[name] = Draft202012Validator(schema, registry=_REGISTRY)
    return _VALIDATORS[name]


def schema_errors(name: str, doc: Any, limit: int = 12) -> list[str]:
    errs = sorted(
        validator_for(name).iter_errors(doc), key=lambda e: list(map(str, e.absolute_path))
    )
    out = []
    for e in errs[:limit]:
        loc = "/".join(str(p) for p in e.absolute_path) or "(root)"
        out.append(f"{loc}: {e.message[:300]}")
    if len(errs) > limit:
        out.append(f"... and {len(errs) - limit} more schema errors")
    return out


@dataclass
class Doc:
    path: Path
    data: Any = None


@dataclass
class LessonDoc:
    path: Path
    front: dict
    body: str
    body_line: int  # line number in the file where the body starts


@dataclass
class Content:
    """Everything under one content root (course/ or course/examples/)."""

    root: Path
    repo: Path = REPO_ROOT
    findings: list[Finding] = field(default_factory=list)
    modules: dict[str, Doc] = field(default_factory=dict)
    lessons: dict[str, LessonDoc] = field(default_factory=dict)
    quizzes: dict[Path, Doc] = field(default_factory=dict)  # keyed by resolved file path
    terms: dict[str, Doc] = field(default_factory=dict)
    domains: dict[str, dict] = field(default_factory=dict)
    problems: dict[str, Doc] = field(default_factory=dict)
    datasets: dict[str, Doc] = field(default_factory=dict)
    tables: dict[str, Doc] = field(default_factory=dict)
    # organisation, business and English content (WS-O): course/org, course/templates, course/english
    org_divisions: Doc | None = None
    org_journey: Doc | None = None
    org_people: Doc | None = None
    org_roles: dict[str, Doc] = field(default_factory=dict)
    org_meetings: dict[str, Doc] = field(default_factory=dict)
    org_documents: dict[str, Doc] = field(default_factory=dict)
    templates: dict[str, LessonDoc] = field(default_factory=dict)  # front matter + Markdown body
    english: dict[str, Doc] = field(default_factory=dict)  # file stem -> doc
    roles_doc: Doc | None = None  # course/roles/roles.yaml
    rounds_doc: Doc | None = None  # course/interview/rounds.yaml
    stories_doc: Doc | None = None  # course/interview/stories.yaml
    questions: dict[str, Doc] = field(default_factory=dict)  # interview question id -> item (path = its file)
    question_files: dict[Path, Doc] = field(default_factory=dict)

    # ---- helpers -------------------------------------------------------------------------
    def rel(self, p: Path) -> str:
        try:
            return p.resolve().relative_to(self.repo.resolve()).as_posix()
        except ValueError:
            return str(p)

    def add(self, severity: str, check: str, where: Path | str, message: str) -> None:
        w = self.rel(where) if isinstance(where, Path) else where
        self.findings.append(Finding(severity, check, w, message))

    def error(self, check: str, where: Path | str, message: str) -> None:
        self.add(ERROR, check, where, message)

    def warn(self, check: str, where: Path | str, message: str) -> None:
        self.add(WARN, check, where, message)

    def path_order(self) -> list[str]:
        """Lesson ids in learning-path order: module order, then lesson order inside the module."""

        def key(lid: str):
            f = self.lessons[lid].front
            mod = self.modules.get(f.get("module"))
            m_order = mod.data.get("order", 10**6) if mod and isinstance(mod.data, dict) else 10**6
            return (
                m_order,
                str(f.get("module")),
                f.get("order", 10**6) if isinstance(f.get("order"), int) else 10**6,
            )

        return sorted(self.lessons, key=key)

    # ---- loading -------------------------------------------------------------------------
    def load(self) -> "Content":
        self._load_modules_and_lessons()
        self._load_glossary()
        self._load_problems()
        self._load_datasets()
        self._load_tables()
        self._load_org()
        self._load_interview_and_roles()
        return self

    def _read_yaml(self, path: Path, check: str) -> Any:
        try:
            return load_yaml_text(path.read_text(encoding="utf8"))
        except yaml.YAMLError as e:
            self.error(check, path, f"invalid YAML: {str(e).splitlines()[0]}")
        except UnicodeDecodeError as e:
            self.error(check, path, f"not UTF-8: {e}")
        return None

    def _load_modules_and_lessons(self) -> None:
        mdir = self.root / "modules"
        if not mdir.is_dir():
            return
        for mod_dir in sorted(p for p in mdir.iterdir() if p.is_dir()):
            mfile = mod_dir / "module.yaml"
            if mfile.is_file():
                data = self._read_yaml(mfile, "load")
                if data is not None:
                    self.modules[
                        (
                            str(data.get("id", mod_dir.name))
                            if isinstance(data, dict)
                            else mod_dir.name
                        )
                    ] = Doc(mfile, data)
            else:
                self.error("load", mod_dir, "module folder has no module.yaml")
            for lf in sorted(mod_dir.glob("*.md")):
                text = lf.read_text(encoding="utf8")
                try:
                    front, body, line = split_front_matter(text)
                except yaml.YAMLError as e:
                    self.error("load", lf, f"invalid front matter YAML: {str(e).splitlines()[0]}")
                    continue
                if not isinstance(front, dict):
                    self.error("load", lf, "lesson file has no YAML front matter (--- ... ---)")
                    continue
                lid = str(front.get("id", lf.stem))
                if lid in self.lessons:
                    self.error("load", lf, f"duplicate lesson id {lid}")
                    continue
                self.lessons[lid] = LessonDoc(lf, front, body, line)
            for qf in (
                sorted((mod_dir / "quizzes").glob("*.y*ml"))
                if (mod_dir / "quizzes").is_dir()
                else []
            ):
                data = self._read_yaml(qf, "load")
                if data is not None:
                    self.quizzes[qf.resolve()] = Doc(qf, data)

    def _load_glossary(self) -> None:
        gdir = self.root / "glossary"
        dfile = gdir / "domains.yaml"
        if dfile.is_file():
            data = self._read_yaml(dfile, "load")
            if isinstance(data, list):
                for d in data:
                    if isinstance(d, dict) and "id" in d:
                        self.domains[str(d["id"])] = d
            elif data is not None:
                self.error("load", dfile, "domains.yaml must be a list of {id, he, en, stage}")
        for tf in sorted((gdir / "terms").glob("*.y*ml")) if (gdir / "terms").is_dir() else []:
            data = self._read_yaml(tf, "load")
            if data is None:
                continue
            tid = str(data.get("id", tf.stem)) if isinstance(data, dict) else tf.stem
            if tid in self.terms:
                self.error("load", tf, f"duplicate term id {tid}")
                continue
            self.terms[tid] = Doc(tf, data)

    def _load_problems(self) -> None:
        pdir = self.root / "problems"
        if not pdir.is_dir():
            return
        for pf in sorted(pdir.rglob("*.y*ml")):
            data = self._read_yaml(pf, "load")
            if data is None:
                continue
            pid = str(data.get("id", pf.stem)) if isinstance(data, dict) else pf.stem
            if pid in self.problems:
                self.error("load", pf, f"duplicate problem id {pid}")
                continue
            self.problems[pid] = Doc(pf, data)

    def _load_datasets(self) -> None:
        ddir = self.root / "datasets"
        for df in sorted(ddir.glob("*.y*ml")) if ddir.is_dir() else []:
            data = self._read_yaml(df, "load")
            if data is None:
                continue
            name = str(data.get("name", df.stem)) if isinstance(data, dict) else df.stem
            self.datasets[name] = Doc(df, data)

    def _load_tables(self) -> None:
        tdir = self.root / "hub" / "tables"
        if not tdir.is_dir():
            return
        for tf in sorted(tdir.glob("*.y*ml")):
            data = self._read_yaml(tf, "load")
            if data is None:
                continue
            tid = str(data.get("id", tf.stem)) if isinstance(data, dict) else tf.stem
            self.tables[tid] = Doc(tf, data)

    def _load_org(self) -> None:
        odir = self.root / "org"
        for name, attr in (
            ("divisions", "org_divisions"),
            ("journey", "org_journey"),
            ("people", "org_people"),
        ):
            f = odir / f"{name}.yaml"
            if f.is_file():
                data = self._read_yaml(f, "load")
                if data is not None:
                    setattr(self, attr, Doc(f, data))
        for sub, store in (
            ("roles", self.org_roles),
            ("meetings", self.org_meetings),
            ("documents", self.org_documents),
        ):
            for f in sorted((odir / sub).glob("*.y*ml")) if (odir / sub).is_dir() else []:
                data = self._read_yaml(f, "load")
                if data is None:
                    continue
                oid = str(data.get("id", f.stem)) if isinstance(data, dict) else f.stem
                if oid in store:
                    self.error("load", f, f"duplicate {sub[:-1]} id {oid}")
                    continue
                store[oid] = Doc(f, data)
        tdir = self.root / "templates"
        for f in sorted(tdir.glob("*.md")) if tdir.is_dir() else []:
            try:
                front, body, line = split_front_matter(f.read_text(encoding="utf8"))
            except yaml.YAMLError as e:
                self.error("load", f, f"invalid front matter YAML: {str(e).splitlines()[0]}")
                continue
            if not isinstance(front, dict):
                self.error("load", f, "template has no YAML front matter (--- ... ---)")
                continue
            self.templates[str(front.get("id", f.stem))] = LessonDoc(f, front, body, line)
        edir = self.root / "english"
        for f in sorted(edir.glob("*.y*ml")) if edir.is_dir() else []:
            data = self._read_yaml(f, "load")
            if data is not None:
                self.english[f.stem] = Doc(f, data)

    def _load_interview_and_roles(self) -> None:
        rf = self.root / "roles" / "roles.yaml"
        if rf.is_file():
            data = self._read_yaml(rf, "load")
            if data is not None:
                self.roles_doc = Doc(rf, data)
        idir = self.root / "interview"
        for name, attr in (("rounds.yaml", "rounds_doc"), ("stories.yaml", "stories_doc")):
            f = idir / name
            if f.is_file():
                data = self._read_yaml(f, "load")
                if data is not None:
                    setattr(self, attr, Doc(f, data))
        qdir = idir / "questions"
        for qf in sorted(qdir.glob("*.y*ml")) if qdir.is_dir() else []:
            data = self._read_yaml(qf, "load")
            if data is None:
                continue
            self.question_files[qf] = Doc(qf, data)
            for item in data if isinstance(data, list) else []:
                qid = str(item.get("id")) if isinstance(item, dict) else None
                if qid is None:
                    continue
                if qid in self.questions:
                    self.error("load", qf, f"duplicate interview question id {qid}")
                    continue
                self.questions[qid] = Doc(qf, item)


def iter_unique(items: Iterable[str]) -> list[str]:
    seen, out = set(), []
    for i in items:
        if i not in seen:
            seen.add(i)
            out.append(i)
    return out
