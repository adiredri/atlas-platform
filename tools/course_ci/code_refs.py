"""Check 3: every code_refs entry points to a real file and a real symbol.

symbol forms, by file type:
  *.py          function, class, Class.method, nested a.b.c, or a top-level variable (resolved with ast)
  *.yaml/*.yml  dotted key path, e.g. resources.jobs.commissions_pipeline.tasks.bronze (list items match
                by their task_key/name/id/key value, or by integer index)
  anything else a text anchor that must occur in the file (SQL, Markdown, Terraform ...)
  "@file"       the whole file (first line)
"""

from __future__ import annotations

import ast
from dataclasses import dataclass
from pathlib import Path

import yaml

from .common import Content

ID_KEYS = ("task_key", "name", "id", "key")


@dataclass(frozen=True)
class Resolved:
    path: str
    symbol: str
    line: int


class RefError(Exception):
    pass


def _py_line(src: str, symbol: str, file: str) -> int:
    try:
        tree = ast.parse(src)
    except SyntaxError as e:
        raise RefError(f"{file} does not parse: {e.msg} (line {e.lineno})") from e
    scope: list[ast.stmt] = tree.body
    node: ast.AST | None = None
    for part in symbol.split("."):
        node = None
        for stmt in scope:
            if (
                isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))
                and stmt.name == part
            ):
                node = stmt
            elif isinstance(stmt, ast.Assign):
                if any(isinstance(t, ast.Name) and t.id == part for t in stmt.targets):
                    node = stmt
            elif (
                isinstance(stmt, ast.AnnAssign)
                and isinstance(stmt.target, ast.Name)
                and stmt.target.id == part
            ):
                node = stmt
            if node is not None:
                break
        if node is None:
            raise RefError(f"symbol {symbol!r} not found in {file} (no {part!r})")
        scope = (
            getattr(node, "body", [])
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))
            else []
        )
    return node.lineno  # type: ignore[union-attr]


def _yaml_line(src: str, symbol: str, file: str) -> int:
    try:
        node = yaml.compose(src, Loader=yaml.SafeLoader)
    except yaml.YAMLError as e:
        raise RefError(f"{file} is not valid YAML") from e
    line = 1
    for part in symbol.split("."):
        if isinstance(node, yaml.MappingNode):
            for k, v in node.value:
                if getattr(k, "value", None) == part:
                    node, line = v, k.start_mark.line + 1
                    break
            else:
                raise RefError(f"key {part!r} of {symbol!r} not found in {file}")
        elif isinstance(node, yaml.SequenceNode):
            found = None
            if part.isdigit() and int(part) < len(node.value):
                found = node.value[int(part)]
            else:
                for item in node.value:
                    if isinstance(item, yaml.MappingNode) and any(
                        getattr(k, "value", None) in ID_KEYS and getattr(v, "value", None) == part
                        for k, v in item.value
                    ):
                        found = item
                        break
            if found is None:
                raise RefError(f"list item {part!r} of {symbol!r} not found in {file}")
            node, line = found, found.start_mark.line + 1
        else:
            raise RefError(f"{symbol!r} goes below a scalar at {part!r} in {file}")
    return line


def resolve(repo: Path, path: str, symbol: str) -> Resolved:
    p = repo / path
    try:
        inside = p.resolve().is_relative_to(repo.resolve())
    except OSError:
        inside = False
    if not inside:
        raise RefError(f"path {path!r} is outside the repo")
    if not p.is_file():
        raise RefError(f"file {path!r} does not exist")
    if symbol == "@file":
        return Resolved(path, symbol, 1)
    src = p.read_text(encoding="utf8", errors="replace")
    if p.suffix == ".py":
        return Resolved(path, symbol, _py_line(src, symbol, path))
    if (
        p.suffix in (".yaml", ".yml")
        and "/" not in symbol
        and " " not in symbol
        and ":" not in symbol
    ):
        return Resolved(path, symbol, _yaml_line(src, symbol, path))
    for i, line in enumerate(src.splitlines(), 1):
        if symbol in line:
            return Resolved(path, symbol, i)
    raise RefError(f"anchor {symbol!r} does not occur in {path}")


def check(c: Content) -> None:
    for lid, les in c.lessons.items():
        for ref in les.front.get("code_refs") or []:
            if not isinstance(ref, dict) or "path" not in ref or "symbol" not in ref:
                continue  # the schema check reports the shape
            try:
                resolve(c.repo, ref["path"], ref["symbol"])
            except RefError as e:
                c.error("code_refs", les.path, str(e))
        for n in les.front.get("adr") or []:
            if not list((c.repo / "docs" / "adr").glob(f"{n}-*.md")):
                c.error("code_refs", les.path, f"adr {n} has no docs/adr/{n}-*.md")
    for tid, d in c.tables.items():
        if not isinstance(d.data, dict):
            continue
        refs = [d.data.get("writer")] + list(d.data.get("readers") or [])
        for ref in refs:
            if isinstance(ref, dict) and "path" in ref and "symbol" in ref:
                try:
                    resolve(c.repo, ref["path"], ref["symbol"])
                except RefError as e:
                    c.error("code_refs", d.path, str(e))
