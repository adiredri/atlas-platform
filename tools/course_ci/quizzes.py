"""Check 6: quiz integrity beyond the schema (the schema already enforces 3-5 questions, 3-5
options, exactly one correct option, an explanation on every option)."""

from __future__ import annotations

import re

from .common import Content

BANNED = re.compile(
    r"(כל התשובות נכונות|אף תשובה|כל האמור לעיל|all of the above|none of the above)", re.I
)


def check(c: Content) -> None:
    for qpath, doc in c.quizzes.items():
        data = doc.data
        if not isinstance(data, dict) or not isinstance(data.get("questions"), list):
            continue  # schema check reports it
        ids = [q.get("id") for q in data["questions"] if isinstance(q, dict)]
        if len(ids) != len(set(ids)):
            c.error("quiz", doc.path, "duplicate question ids")
        positions = []
        for q in data["questions"]:
            if not isinstance(q, dict) or not isinstance(q.get("options"), list):
                continue
            texts = [str(o.get("text", "")).strip() for o in q["options"] if isinstance(o, dict)]
            if len(texts) != len(set(texts)):
                c.error("quiz", doc.path, f"{q.get('id')}: two options have the same text")
            for o in q["options"]:
                if isinstance(o, dict):
                    if BANNED.search(str(o.get("text", ""))):
                        c.error(
                            "quiz",
                            doc.path,
                            f"{q.get('id')}: 'all/none of the above' options are not allowed (one correct answer, a reason for each option)",
                        )
                    if len(str(o.get("explain", "")).strip()) < 12:
                        c.error(
                            "quiz",
                            doc.path,
                            f"{q.get('id')}: every option needs a real explanation, not a stub",
                        )
            correct = [
                i
                for i, o in enumerate(q["options"])
                if isinstance(o, dict) and o.get("correct") is True
            ]
            if len(correct) == 1:
                positions.append(correct[0])
        if len(positions) >= 4 and len(set(positions)) == 1:
            c.warn(
                "quiz",
                doc.path,
                "the correct option is in the same position in every question; shuffle them",
            )
