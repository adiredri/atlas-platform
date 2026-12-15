"""Command line: python -m tools.course_ci {validate,build} ..."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from . import anatomy, bidi, code_refs, coverage, interview, link_lessons, org, problems, quizzes, schema_check, terms
from .common import ERROR, REPO_ROOT, Content

CHECKS = {
    "schema": schema_check.check,
    "anatomy": anatomy.check,
    "code_refs": code_refs.check,
    "terms": terms.check,
    "quiz": quizzes.check,
    "bidi": bidi.check,
    "problems": problems.check,
    "org": org.check,
    "interview": interview.check,
}


def load_content(root: Path) -> Content:
    return Content(root=root.resolve()).load()


def validate(
    root: Path, only: list[str] | None = None, enforce_coverage: bool = False
) -> tuple[Content, dict | None]:
    c = load_content(root)
    for name, fn in CHECKS.items():
        if only and name not in only:
            continue
        fn(c)
    cov = None
    if not only or "coverage" in only:
        cov = coverage.check(c, enforce=enforce_coverage)
    return c, cov


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="course_ci")
    sub = ap.add_subparsers(dest="cmd", required=True)
    v = sub.add_parser("validate", help="run the content validators")
    v.add_argument(
        "--root", default=str(REPO_ROOT / "course"), help="content root (default: course/)"
    )
    v.add_argument("--only", nargs="*", choices=[*CHECKS, "coverage"], help="run only these checks")
    v.add_argument(
        "--enforce-coverage",
        action="store_true",
        help="fail when a significant repo file is not linked",
    )
    v.add_argument("--strict", action="store_true", help="treat warnings as errors")
    v.add_argument("--coverage-json", help="write the coverage report to this file")
    b = sub.add_parser("build", help="compile the content to JSON for the site")
    b.add_argument("--root", default=str(REPO_ROOT / "course"))
    b.add_argument("--out", default=str(REPO_ROOT / "site" / "public" / "content"))
    b.add_argument(
        "--sha", default=None, help="commit SHA to pin GitHub links to (default: git HEAD)"
    )
    k = sub.add_parser("link-lessons", help="fill each term's `lessons:` from the lessons that introduce it")
    k.add_argument("--root", default=str(REPO_ROOT / "course"))
    k.add_argument("--check", action="store_true", help="only report; exit 1 when a block is out of date")
    args = ap.parse_args(argv)

    if args.cmd == "link-lessons":
        c = load_content(Path(args.root))
        if args.check:
            old = link_lessons.stale(c)
            for tid in sorted(old):
                print(f"glossary/terms/{tid}.yaml: lessons is out of date (want {', '.join(old[tid]) or 'none'})")
            print(f"{len(old)} out-of-date entr{'y' if len(old) == 1 else 'ies'}")
            return 1 if old else 0
        changed = link_lessons.apply(c)
        print(f"updated {len(changed)} term file(s)")
        return 0

    if args.cmd == "validate":
        c, cov = validate(Path(args.root), args.only, args.enforce_coverage)
        for f in sorted(c.findings, key=lambda f: (f.severity != ERROR, f.check, f.where)):
            print(f)
        errors = sum(f.severity == ERROR for f in c.findings)
        warns = len(c.findings) - errors
        print(
            f"\ncourse_ci: {len(c.modules)} modules, {len(c.lessons)} lessons, {len(c.terms)} terms, "
            f"{len(c.problems)} problems, {len(c.tables)} tables, {len(c.org_roles)} roles, "
            f"{len(c.org_meetings)} meetings, {len(c.org_documents)} documents, {len(c.templates)} templates, {len(c.org_people.data) if c.org_people else 0} people; "
            f"{errors} error(s), {warns} warning(s)"
        )
        if cov and args.coverage_json:
            Path(args.coverage_json).write_text(
                json.dumps(cov, ensure_ascii=False, indent=2), encoding="utf8"
            )
        return 1 if errors or (args.strict and warns) else 0

    from .build_content import build

    c, _ = validate(Path(args.root))
    errs = [f for f in c.findings if f.severity == ERROR]
    if errs:
        for f in errs:
            print(f, file=sys.stderr)
        print(f"build aborted: {len(errs)} validation error(s)", file=sys.stderr)
        return 1
    manifest = build(c, Path(args.out), args.sha)
    print(
        f"built {sum(len(a['files']) for a in manifest['areas'].values())} chunk file(s) into {args.out}"
    )
    return 0
