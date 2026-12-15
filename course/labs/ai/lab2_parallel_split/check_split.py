"""Lab 2 helper: check that a feature split into parallel briefs is really independent.

A brief is a YAML file with these keys:

    id: contract            # unique, kebab-case
    goal: one sentence
    owns: [glob, ...]       # paths this thread may edit (fnmatch globs, `*` also crosses `/`)
    creates: [path, ...]    # new files this thread will add (so overlap can be checked before they exist)
    never_touch: [glob]     # paths nobody on this feature edits
    depends_on: [id]        # briefs that must merge first
    interface: text         # what other threads may rely on (names, columns, signatures)
    done:
      commands: [shell command that must pass]
      statements: [a human-checkable sentence]

`analyze` returns a list of problems. An empty list means the split is safe to run in parallel.
"""

from __future__ import annotations

import fnmatch
import subprocess
from dataclasses import dataclass
from pathlib import Path

import yaml

MAX_PARALLEL = 4


@dataclass
class Brief:
    id: str
    goal: str
    owns: list[str]
    creates: list[str]
    never_touch: list[str]
    depends_on: list[str]
    interface: str
    commands: list[str]
    statements: list[str]


def load_briefs(directory: Path) -> list[Brief]:
    briefs = []
    for path in sorted(directory.glob("*.yaml")):
        raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
        done = raw.get("done") or {}
        briefs.append(
            Brief(
                id=str(raw.get("id", "")),
                goal=str(raw.get("goal", "")),
                owns=list(raw.get("owns") or []),
                creates=list(raw.get("creates") or []),
                never_touch=list(raw.get("never_touch") or []),
                depends_on=list(raw.get("depends_on") or []),
                interface=str(raw.get("interface") or ""),
                commands=list(done.get("commands") or []),
                statements=list(done.get("statements") or []),
            )
        )
    return briefs


def repo_files(repo: Path) -> list[str]:
    out = subprocess.run(
        ["git", "ls-files"], cwd=repo, capture_output=True, text=True, check=True
    ).stdout
    return [line for line in out.splitlines() if line]


def _matches(path: str, globs: list[str]) -> bool:
    return any(fnmatch.fnmatch(path, g) for g in globs)


def _depends_on_cycle(briefs: list[Brief]) -> bool:
    graph = {b.id: b.depends_on for b in briefs}
    state: dict[str, int] = {}

    def visit(node: str) -> bool:
        if state.get(node) == 1:
            return True
        if state.get(node) == 2:
            return False
        state[node] = 1
        if any(visit(n) for n in graph.get(node, []) if n in graph):
            return True
        state[node] = 2
        return False

    return any(visit(n) for n in graph)


def analyze(briefs: list[Brief], files: list[str]) -> list[str]:
    problems: list[str] = []
    ids = [b.id for b in briefs]
    if len(briefs) < 2:
        problems.append("a split needs at least two briefs")
    if len(set(ids)) != len(ids) or "" in ids:
        problems.append("brief ids must be unique and not empty")
    if len(briefs) > MAX_PARALLEL:
        problems.append(f"{len(briefs)} briefs: more than {MAX_PARALLEL} threads in parallel")

    candidates = sorted(set(files) | {p for b in briefs for p in b.creates})
    for b in briefs:
        if not b.goal.strip():
            problems.append(f"{b.id}: no goal")
        if not b.owns and not b.creates:
            problems.append(f"{b.id}: owns nothing")
        if not b.commands:
            problems.append(f"{b.id}: no runnable command in done.commands")
        if not b.statements:
            problems.append(f"{b.id}: no human-checkable done statement")
        for dep in b.depends_on:
            if dep not in ids:
                problems.append(f"{b.id}: depends on unknown brief {dep}")
            elif not b.interface and dep == b.id:
                problems.append(f"{b.id}: depends on itself")
        for created in b.creates:
            if _matches(created, b.never_touch):
                problems.append(f"{b.id}: creates {created}, which is in never_touch")

    # a dependency needs a stated interface on the brief that is depended on
    by_id = {b.id: b for b in briefs}
    for b in briefs:
        for dep in b.depends_on:
            if dep in by_id and not by_id[dep].interface.strip():
                problems.append(f"{dep}: {b.id} depends on it, so it must state its interface")
    if _depends_on_cycle(briefs):
        problems.append("depends_on has a cycle")

    # ownership: every candidate path must have at most one owner
    for path in candidates:
        owners = [b.id for b in briefs if _matches(path, b.owns + b.creates)]
        if len(owners) > 1:
            problems.append(f"{path} is owned by {', '.join(owners)}")
    return problems


def check_changes(briefs: list[Brief], changes: dict[str, list[str]]) -> list[str]:
    """After the run: which files did each thread really touch?

    `changes` maps a brief id to the files its branch changed (for example from
    `git diff --name-only main...branch`). A file touched by two threads is a merge conflict
    waiting to happen, and a file outside `owns` is a thread that left its lane.
    """
    problems: list[str] = []
    by_id = {b.id: b for b in briefs}
    touched: dict[str, list[str]] = {}
    for brief_id, paths in changes.items():
        brief = by_id.get(brief_id)
        if brief is None:
            problems.append(f"changes mention unknown brief {brief_id}")
            continue
        for path in paths:
            touched.setdefault(path, []).append(brief_id)
            if not _matches(path, brief.owns + brief.creates):
                problems.append(f"{brief_id} touched {path}, outside its lane")
            if _matches(path, brief.never_touch):
                problems.append(f"{brief_id} touched {path}, which is never_touch")
    for path, owners in touched.items():
        if len(owners) > 1:
            problems.append(f"conflict: {path} changed by {', '.join(owners)}")
    return problems


def main(argv: list[str] | None = None) -> int:
    import argparse
    import json

    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("briefs", type=Path, help="folder with the brief YAML files")
    parser.add_argument("--changes", type=Path, help="JSON file: {brief id: [changed files]}")
    parser.add_argument("--repo", type=Path, default=Path("."))
    args = parser.parse_args(argv)
    briefs = load_briefs(args.briefs)
    problems = analyze(briefs, repo_files(args.repo))
    if args.changes:
        problems += check_changes(briefs, json.loads(args.changes.read_text(encoding="utf-8")))
    for problem in problems:
        print("PROBLEM:", problem)
    print("OK" if not problems else f"{len(problems)} problem(s)")
    return 1 if problems else 0


if __name__ == "__main__":
    raise SystemExit(main())
