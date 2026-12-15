import type { MessageMeta, MessageRow } from '../types';

export const MAX_BODY = 2000;
export const MAX_QUOTE = 250;

/** Normalises what the person typed: LF line breaks, no trailing blank lines, at most 2000 characters. */
export function cleanBody(raw: string): string {
  const printable = [...raw.replace(/\r\n?/g, '\n')].filter((ch) => ch === '\n' || ch === '\t' || ch.charCodeAt(0) >= 32).join('');
  return printable.trim().slice(0, MAX_BODY);
}

const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;

/** Links to lessons and problems inside a message turn into cards. Only this site's own paths count. */
export function extractCards(body: string, max = 3): Array<{ kind: 'lesson' | 'problem'; id: string }> {
  const out: Array<{ kind: 'lesson' | 'problem'; id: string }> = [];
  const seen = new Set<string>();
  for (const m of body.matchAll(/(?:^|[\s(])(?:https?:\/\/[^\s/]+)?\/(lesson|arena)\/([A-Za-z0-9][A-Za-z0-9._:-]{0,95})/g)) {
    const kind = m[1] === 'lesson' ? 'lesson' : 'problem';
    const id = m[2]!;
    if (!ID.test(id) || seen.has(`${kind}:${id}`)) continue;
    seen.add(`${kind}:${id}`);
    out.push({ kind, id });
    if (out.length >= max) break;
  }
  return out;
}

const bytes = (s: string) => new TextEncoder().encode(s).length;

/** The `meta` column: a spoiler flag, a quoted code line, a lesson or problem card. The database allows 1000 bytes. */
export function buildMeta(opts: { spoiler?: boolean; quote?: string; card?: { kind: 'lesson' | 'problem'; id: string } | null }): MessageMeta {
  const meta: MessageMeta = {};
  if (opts.spoiler) meta.spoiler = true;
  const quote = opts.quote?.replace(/\r\n?/g, '\n').trim().slice(0, MAX_QUOTE);
  if (quote) meta.quote = { text: quote };
  if (opts.card && ID.test(opts.card.id)) meta.card = { kind: opts.card.kind, id: opts.card.id };
  // a Hebrew quote is two bytes a letter: shrink it until the whole column fits
  while (meta.quote && bytes(JSON.stringify(meta)) > 1000) meta.quote = { text: meta.quote.text.slice(0, Math.floor(meta.quote.text.length * 0.8)) };
  return meta;
}

/** Whatever the database returns for `meta` is data, not code: keep only the shapes we render. */
export function parseMeta(raw: unknown): MessageMeta {
  if (!raw || typeof raw !== 'object') return {};
  const r = raw as Record<string, unknown>;
  const out: MessageMeta = {};
  if (r.spoiler === true) out.spoiler = true;
  const q = r.quote as { text?: unknown } | undefined;
  if (q && typeof q.text === 'string') out.quote = { text: q.text.slice(0, MAX_QUOTE) };
  const c = r.card as { kind?: unknown; id?: unknown } | undefined;
  if (c && (c.kind === 'lesson' || c.kind === 'problem') && typeof c.id === 'string' && ID.test(c.id)) out.card = { kind: c.kind, id: c.id };
  return out;
}

export interface ThreadNode {
  message: MessageRow;
  replies: MessageRow[];
}

/** Top-level messages in order, each with its replies (one level, like the spec's "answer in the discussion"). */
export function threadTree(messages: readonly MessageRow[]): ThreadNode[] {
  const byId = new Map(messages.map((m) => [m.id, m]));
  const rootOf = (m: MessageRow): number => {
    let cur = m;
    for (let i = 0; i < 20 && cur.parent_id !== null; i++) {
      const p = byId.get(cur.parent_id);
      if (!p) return cur.id;
      cur = p;
    }
    return cur.id;
  };
  const nodes = new Map<number, ThreadNode>();
  const sorted = [...messages].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id - b.id);
  for (const m of sorted) if (m.parent_id === null || !byId.has(m.parent_id)) nodes.set(m.id, { message: m, replies: [] });
  for (const m of sorted) {
    if (nodes.has(m.id)) continue;
    nodes.get(rootOf(m))?.replies.push(m);
  }
  return [...nodes.values()];
}

/** Messages the other person wrote after I last opened the conversation. */
export function unreadCount(messages: readonly Pick<MessageRow, 'sender_id' | 'created_at'>[], lastReadAt: string | null, me: string): number {
  const since = lastReadAt ? Date.parse(lastReadAt) : 0;
  return messages.filter((m) => m.sender_id !== me && Date.parse(m.created_at) > since).length;
}

/** Day labels for a chat: "היום", "אתמול", or the date. */
export function dayLabel(iso: string, now: Date): string {
  const d = new Date(iso);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(now) - start(d)) / 86_400_000);
  if (diff === 0) return 'היום';
  if (diff === 1) return 'אתמול';
  return new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long' }).format(d);
}
