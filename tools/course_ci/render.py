"""Safe Markdown -> HTML renderer for lesson bodies and library entries.

Safety: raw HTML in the source is escaped (html=False), the result is sanitised with an
allow-list (nh3), and only https links survive. Then iso() isolates Latin runs for bidi.
"""

from __future__ import annotations

import html as _html
import re
from dataclasses import dataclass, field

import nh3
from markdown_it import MarkdownIt
from mdit_py_plugins.container import container_plugin

from .code_refs import RefError, resolve
from .iso import iso_html
from .markup import CALLOUT_KINDS, TERM_REF, mask_code, match_ref

REPO_URL = "https://github.com/adiredri/insurance-agent-commissions"

ALLOWED_TAGS = {
    "p",
    "h2",
    "h3",
    "h4",
    "ul",
    "ol",
    "li",
    "strong",
    "em",
    "del",
    "code",
    "pre",
    "a",
    "blockquote",
    "table",
    "thead",
    "tbody",
    "tr",
    "th",
    "td",
    "hr",
    "br",
    "aside",
    "bdi",
    "div",
    "span",
}
ALLOWED_ATTRS = {
    "a": {"href", "class", "data-term", "data-ref"},
    "code": {"class", "dir"},
    "pre": {"dir", "class"},
    "aside": {"class", "data-kind"},
    "th": {"align"},
    "td": {"align"},
    "div": {"class"},
    "span": {"class"},
}


@dataclass
class RenderContext:
    """What the renderer needs to resolve [[terms]] and ref: links."""

    term_names: dict[str, str] = field(default_factory=dict)  # id -> display text (English name)
    code_refs: list[dict] = field(default_factory=list)
    repo_root: "object | None" = None
    sha: str = "main"
    problems: list[str] = field(
        default_factory=list
    )  # unresolved ref: names (filled while rendering)


def _make_md(ctx: RenderContext) -> MarkdownIt:
    md = MarkdownIt("commonmark", {"html": False, "linkify": False, "typographer": False})
    md.enable("table").enable("strikethrough")

    def callout(kind: str):
        def render(self, tokens, idx, options, env):  # noqa: ANN001
            if tokens[idx].nesting == 1:
                return f'<aside class="callout callout-{kind}" data-kind="{kind}">\n'
            return "</aside>\n"

        return render

    for kind in CALLOUT_KINDS:
        md.use(container_plugin, name=kind, marker=":", render=callout(kind))

    def link_open(self, tokens, idx, options, env):  # noqa: ANN001
        tok = tokens[idx]
        href = tok.attrGet("href") or ""
        if href.startswith("term:"):
            tid = href[5:]
            tok.attrSet("href", f"/term/{tid}")
            tok.attrSet("class", "term")
            tok.attrSet("data-term", tid)
        elif href.startswith("ref:"):
            name = href[4:]
            ref = match_ref(ctx.code_refs, name)
            if ref is None:
                ctx.problems.append(name)
                tok.attrSet("href", "#")
            else:
                try:
                    r = resolve(ctx.repo_root, ref["path"], ref["symbol"])  # type: ignore[arg-type]
                    tok.attrSet("href", f"{REPO_URL}/blob/{ctx.sha}/{r.path}#L{r.line}")
                except RefError:
                    ctx.problems.append(name)
                    tok.attrSet("href", "#")
            tok.attrSet("class", "coderef")
            tok.attrSet("data-ref", name)
        return self.renderToken(tokens, idx, options, env)

    md.add_render_rule("link_open", link_open)

    def fence(self, tokens, idx, options, env):  # noqa: ANN001
        tok = tokens[idx]
        lang = (tok.info or "").strip().split()[0] if tok.info else ""
        cls = f' class="language-{re.sub(r"[^a-z0-9+-]", "", lang.lower())}"' if lang else ""
        return f'<pre dir="ltr"><code{cls} dir="ltr">{_html.escape(tok.content)}</code></pre>\n'

    md.add_render_rule("fence", fence)
    return md


def expand_terms(body: str, term_names: dict[str, str]) -> str:
    """[[id]] and [[id|text]] -> markdown links with the internal term: scheme. Code is untouched."""
    masked = mask_code(body)
    out, last = [], 0
    for m in TERM_REF.finditer(masked):
        tid = m.group(1).strip()
        text = (m.group(2) or "").strip() or term_names.get(tid, tid)
        text = text.replace("[", "\\[").replace("]", "\\]")
        out.append(body[last : m.start()])
        out.append(f"[{text}](term:{tid})")
        last = m.end()
    out.append(body[last:])
    return "".join(out)


def sanitize(raw_html: str) -> str:
    return nh3.clean(
        raw_html,
        tags=ALLOWED_TAGS,
        attributes=ALLOWED_ATTRS,
        url_schemes={"https"},
        link_rel="noopener noreferrer",
        strip_comments=True,
    )


def render_markdown(body: str, ctx: RenderContext | None = None) -> str:
    ctx = ctx or RenderContext()
    md = _make_md(ctx)
    raw = md.render(expand_terms(body, ctx.term_names))
    # internal links (/term/x, GitHub https) must survive the https-only sanitiser
    return iso_html(sanitize(raw))
