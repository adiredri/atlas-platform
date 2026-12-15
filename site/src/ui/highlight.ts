/*
  A tiny syntax highlighter for the code shown in lessons and the editor. It is not a parser:
  it only needs to colour keywords, functions, strings, numbers and comments the way the spec
  shows them. Real editing uses CodeMirror 6 (added by the engines workstream).
*/

export type TokenKind = 'kw' | 'fn' | 'st' | 'nu' | 'cm' | 'plain';
export interface Token {
  text: string;
  kind: TokenKind;
}
export type CodeLang = 'sql' | 'python' | 'text';

const SQL_KW = new Set(
  `select from where group by order having limit offset join left right inner outer full cross on using union all distinct as with and or not in is null like between case when then else end insert into values update set delete merge create table view replace alter drop partition over qualify desc asc exists true false interval cast primary key default if`.split(
    /\s+/,
  ),
);
const PY_KW = new Set(
  `def class return if elif else for while in not and or is import from as with try except finally raise yield lambda pass break continue None True False async await assert del global nonlocal`.split(
    /\s+/,
  ),
);

const SQL_RE = /(--[^\n]*|\/\*[\s\S]*?\*\/)|('(?:[^']|'')*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)(?=\s*\()|([A-Za-z_][A-Za-z0-9_]*)/g;
const PY_RE = /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)(?=\s*\()|([A-Za-z_][A-Za-z0-9_]*)/g;

export function highlight(code: string, lang: CodeLang): Token[] {
  if (lang === 'text') return [{ text: code, kind: 'plain' }];
  const re = new RegExp(lang === 'sql' ? SQL_RE : PY_RE);
  const kw = lang === 'sql' ? SQL_KW : PY_KW;
  const out: Token[] = [];
  let last = 0;
  for (const m of code.matchAll(re)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push({ text: code.slice(last, idx), kind: 'plain' });
    const [text, comment, str, num, fn, word] = m;
    let kind: TokenKind = 'plain';
    if (comment) kind = 'cm';
    else if (str) kind = 'st';
    else if (num) kind = 'nu';
    else if (fn) kind = kw.has(lang === 'sql' ? fn.toLowerCase() : fn) ? 'kw' : 'fn';
    else if (word) kind = kw.has(lang === 'sql' ? word.toLowerCase() : word) ? 'kw' : 'plain';
    out.push({ text, kind });
    last = idx + text.length;
  }
  if (last < code.length) out.push({ text: code.slice(last), kind: 'plain' });
  return out;
}

export const TOKEN_CLASS: Record<TokenKind, string> = {
  kw: 'text-syn-kw',
  fn: 'text-syn-fn',
  st: 'text-syn-st',
  nu: 'text-syn-nu',
  cm: 'text-syn-cm',
  plain: '',
};
