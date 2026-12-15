"""Bidi isolation: wrap every run of Latin text that sits inside Hebrew text in <bdi>.

A port of the spec's iso() (spec #bidi), run at build time so authors never think about it.
Why: neutral characters (. , ! ) - ) take their direction from their neighbours, so without
isolation "Table not found!" jumps its "!" to the wrong side and lists reverse.
"""

from __future__ import annotations

import html
import re

HEBREW = re.compile(r"[֐-׿]")
LATIN = re.compile(r"[A-Za-z]")
# same pattern as the spec: a word that starts with a letter, optionally followed by more words
RUN = re.compile(r"[A-Za-z][A-Za-z0-9_\-/+#.'&]*(?: [A-Za-z0-9][A-Za-z0-9_\-/+#.'&]*)*")
SKIP_TAGS = {"code", "pre", "bdi", "script", "style", "textarea", "svg", "button"}
_TOKEN = re.compile(r"(<[^>]*>)")
_TAG_NAME = re.compile(r"<(/?)([A-Za-z][A-Za-z0-9-]*)")


def isolate_plain(text: str) -> str:
    """Isolate Latin runs in a plain-text node and return it HTML-escaped.
    Text without both Hebrew and Latin is only escaped."""
    if not (HEBREW.search(text) and LATIN.search(text)):
        return html.escape(text, quote=False)
    out: list[str] = []
    last = 0
    for m in RUN.finditer(text):
        run = m.group(0).rstrip(
            ".'"
        )  # trailing dot/apostrophe is punctuation, not part of the term
        out.append(html.escape(text[last : m.start()], quote=False))
        out.append("<bdi>" + html.escape(run, quote=False) + "</bdi>")
        last = m.start() + len(run)
    out.append(html.escape(text[last:], quote=False))
    return "".join(out)


_INLINE_LATIN_ONLY = re.compile(r"<(a|strong|em|del)\b([^>]*)>([^<>]*)</\1>")


def _wrap_latin_only_inlines(fragment: str) -> str:
    """<strong>Spark</strong> inside a Hebrew sentence: the inline element holds only Latin, so no
    text node mixes both scripts. Isolate its content as a unit."""

    def sub(m: re.Match[str]) -> str:
        inner = html.unescape(m.group(3))
        if LATIN.search(inner) and not HEBREW.search(inner):
            return f"<{m.group(1)}{m.group(2)}><bdi>{m.group(3)}</bdi></{m.group(1)}>"
        return m.group(0)

    return _INLINE_LATIN_ONLY.sub(sub, fragment)


def iso_html(fragment: str) -> str:
    """Apply isolation to the text nodes of an HTML fragment (skips code, pre, bdi ...)."""
    fragment = _wrap_latin_only_inlines(fragment)
    out: list[str] = []
    stack: list[str] = []
    for tok in _TOKEN.split(fragment):
        if not tok:
            continue
        if tok.startswith("<"):
            m = _TAG_NAME.match(tok)
            if (
                m
                and not tok.endswith("/>")
                and m.group(2).lower() not in {"br", "hr", "img", "input"}
            ):
                name = m.group(2).lower()
                if m.group(1):
                    if name in stack:
                        while stack and stack.pop() != name:
                            pass
                else:
                    stack.append(name)
            out.append(tok)
        elif any(t in SKIP_TAGS for t in stack):
            out.append(tok)
        else:
            out.append(isolate_plain(html.unescape(tok)))
    return "".join(out)


def unisolated_runs(fragment: str) -> list[str]:
    """Latin runs (2+ letters) left in Hebrew-containing text nodes outside code/bdi. Empty when
    isolation is complete. Used by the bidi lint on the rendered output."""
    found: list[str] = []
    stack: list[str] = []
    for tok in _TOKEN.split(fragment):
        if not tok:
            continue
        if tok.startswith("<"):
            m = _TAG_NAME.match(tok)
            if (
                m
                and not tok.endswith("/>")
                and m.group(2).lower() not in {"br", "hr", "img", "input"}
            ):
                name = m.group(2).lower()
                if m.group(1):
                    if name in stack:
                        while stack and stack.pop() != name:
                            pass
                else:
                    stack.append(name)
        elif not any(t in SKIP_TAGS for t in stack):
            text = html.unescape(tok)
            if HEBREW.search(text):
                found += [r.group(0) for r in re.finditer(r"[A-Za-z]{2,}", text)]
    return found
