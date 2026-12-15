"""Lesson Markdown extensions and helpers for reading them without rendering.

Syntax that authors use in a lesson body:

    [[scd2]]                  term reference, shown as the term's English name, hover = definition
    [[scd2|the SCD2 table]]   term reference with custom text
    [`scd2_merge`](ref:scd2_merge)   link to a code_refs entry; the build turns it into a GitHub
                                     link pinned to the commit SHA, with the resolved line number
    :::tip ... :::           callout. kinds: tip, trap, interview, repo
"""

from __future__ import annotations

import re

CALLOUT_KINDS = ("tip", "trap", "interview", "repo")

_FENCE_OPEN = re.compile(r"^(\s*)(`{3,}|~{3,})")
_INLINE_CODE = re.compile(r"(`+)(?!`)(.+?)(?<!`)\1(?!`)", re.S)
TERM_REF = re.compile(r"\[\[([^\]|\n]+)(?:\|([^\]\n]*))?\]\]")
REF_LINK = re.compile(r"\]\(ref:([^)\s]+)\)")
RAW_HTML = re.compile(r"</?[A-Za-z][A-Za-z0-9-]*(?:\s[^>\n]*)?/?>|<!--")
# invisible bidi control characters: LRM, RLM, embeddings/overrides, isolates
BIDI_CONTROLS = re.compile("[‎‏‪-‮⁦-⁩]")


def mask_code(text: str) -> str:
    """Replace fenced and inline code with spaces of the same length (newlines kept), so regex
    matches on the result have the same offsets and line numbers as the original text."""
    out: list[str] = []
    fence: str | None = None
    for line in text.splitlines(keepends=True):
        m = _FENCE_OPEN.match(line)
        if fence is None and m:
            fence = m.group(2)[0] * len(m.group(2))
            out.append(re.sub(r"[^\n]", " ", line))
        elif fence is not None:
            if line.strip().startswith(fence[0] * len(fence)) and not line.strip().strip(fence[0]):
                fence = None
            out.append(re.sub(r"[^\n]", " ", line))
        else:
            out.append(_INLINE_CODE.sub(lambda mm: re.sub(r"[^\n]", " ", mm.group(0)), line))
    return "".join(out)


def line_of(text: str, offset: int) -> int:
    return text.count("\n", 0, offset) + 1


def term_refs(body: str) -> list[tuple[str, int]]:
    masked = mask_code(body)
    return [(m.group(1).strip(), line_of(masked, m.start())) for m in TERM_REF.finditer(masked)]


def ref_links(body: str) -> list[tuple[str, int]]:
    masked = mask_code(body)
    return [(m.group(1), line_of(masked, m.start())) for m in REF_LINK.finditer(masked)]


def match_ref(code_refs: list[dict], name: str) -> dict | None:
    """Find the code_refs entry a `ref:<name>` link points to: exact symbol, else a unique entry
    whose symbol ends with `.name`."""
    refs = [r for r in code_refs or [] if isinstance(r, dict) and "symbol" in r]
    exact = [r for r in refs if r["symbol"] == name]
    if exact:
        return exact[0]
    tail = [r for r in refs if r["symbol"].split(".")[-1] == name]
    return tail[0] if len(tail) == 1 else None
