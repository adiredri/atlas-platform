"""Fixtures: a throw-away copy of the golden examples that each test can break on purpose."""

from __future__ import annotations

import shutil
from pathlib import Path

import pytest

from tools.course_ci.cli import validate
from tools.course_ci.common import REPO_ROOT

EXAMPLES = REPO_ROOT / "course" / "examples"
LESSON = "modules/m05/m05-l3.md"
QUIZ = "modules/m05/quizzes/m05-l3.yaml"


class Sandbox:
    def __init__(self, root: Path):
        self.root = root

    def read(self, rel: str) -> str:
        return (self.root / rel).read_text(encoding="utf8")

    def write(self, rel: str, text: str) -> None:
        p = self.root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf8")

    def replace(self, rel: str, old: str, new: str) -> None:
        text = self.read(rel)
        assert old in text, f"{old!r} not found in {rel}"
        self.write(rel, text.replace(old, new, 1))

    def mutate(self, rel: str, fn) -> None:
        """Load a YAML file, let `fn` change the document in place, write it back."""
        import yaml

        doc = yaml.safe_load(self.read(rel))
        fn(doc)
        self.write(rel, yaml.safe_dump(doc, allow_unicode=True, sort_keys=False, width=1000))

    def run(self, only: list[str] | None = None, **kw):
        content, cov = validate(self.root, only, **kw)
        return content.findings

    def errors(self, check: str, only: list[str] | None = None) -> list[str]:
        return [
            f.message
            for f in self.run(only or [check])
            if f.severity == "error" and f.check == check
        ]


@pytest.fixture
def sandbox(tmp_path: Path) -> Sandbox:
    dst = tmp_path / "course_copy"
    shutil.copytree(EXAMPLES, dst)
    return Sandbox(dst)
