/**
 * The gaps notebook ("מחברת חסרים", spec #gaps): the shapes, the rules and the pure helpers.
 * Everything here is free of React and of the network so it can be tested on its own.
 */

export const KINDS = ['term', 'topic', 'unclear', 'idea', 'bug'] as const;
export type GapKind = (typeof KINDS)[number];
export const KIND_LABEL: Record<GapKind, string> = {
  term: 'מונח חסר',
  topic: 'נושא חסר',
  unclear: 'הסבר לא ברור',
  idea: 'הצעה',
  bug: 'באג',
};

export const PRIORITIES = ['low', 'medium', 'high'] as const;
export type GapPriority = (typeof PRIORITIES)[number];
export const PRIORITY_LABEL: Record<GapPriority, string> = { low: 'נמוכה', medium: 'בינונית', high: 'גבוהה' };

export const STATUSES = ['draft', 'sent', 'in_progress', 'added', 'rejected'] as const;
export type GapStatus = (typeof STATUSES)[number];
export const STATUS_LABEL: Record<GapStatus, string> = {
  draft: 'טיוטה',
  sent: 'נשלח',
  in_progress: 'בטיפול',
  added: 'נוסף לאתר',
  rejected: 'נדחה',
};

export const MAX_TEXT = 1000;
export const MAX_QUOTE = 300;
export const MAX_PAGE_REF = 300;

/** A note as the device keeps it: the server's columns plus a little bookkeeping for the offline queue. */
export interface GapNote {
  id: string;
  /** the account that wrote it; null while nobody was signed in (the next sign-in on this device adopts it) */
  owner: string | null;
  kind: GapKind;
  text: string;
  page_ref: string | null;
  quote: string | null;
  priority: GapPriority;
  status: GapStatus;
  admin_note: string | null;
  resolved_ref: string | null;
  created_at: string;
  sent_at: string | null;
  /** has local changes the server has not seen */
  dirty: boolean;
  /** exists on the server */
  synced: boolean;
  /** removed by the owner; kept until the server confirms */
  deleted?: boolean;
  /** the server refused it for a reason a retry cannot fix (e.g. invalid text); shown to the person */
  error?: 'invalid' | 'too_many';
}

/** A row of `gap_notes` as the server returns it. */
export interface ServerGap {
  id: string;
  user_id: string;
  kind: GapKind;
  text: string;
  page_ref: string | null;
  quote: string | null;
  priority: GapPriority;
  status: GapStatus;
  admin_note: string | null;
  resolved_ref: string | null;
  created_at: string;
  sent_at: string | null;
}

/** An item in the admin inbox (from the gap-admin function). */
export interface InboxItem extends Omit<ServerGap, 'user_id'> {
  user_id: string;
  username: string;
  display_name: string;
  dup_of: string | null;
}

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

/** Trims, drops control characters (the database refuses them) and clamps. Newlines and tabs stay. */
export function cleanText(s: string, max = MAX_TEXT): string {
  return s.replace(CONTROL, '').replace(/\r\n?/g, '\n').trim().slice(0, max);
}

export function textProblem(s: string): string | null {
  const t = cleanText(s);
  if (!t) return 'כתוב כמה מילים על מה שחסר.';
  if (s.trim().length > MAX_TEXT) return `אפשר עד ${MAX_TEXT} תווים.`;
  return null;
}

/** A site path (with optional #anchor) that is safe to keep and to link to. Anything else becomes null. */
export function pageRefOf(pathname: string, hash = ''): string | null {
  const ref = `${pathname}${hash}`;
  return ref.startsWith('/') && !ref.startsWith('//') && ref.length <= MAX_PAGE_REF && !/[\s\\]/.test(ref) ? ref : null;
}

export function newNote(
  input: { kind: GapKind; text: string; page_ref?: string | null; quote?: string | null; priority?: GapPriority; send?: boolean },
  owner: string | null,
  now = new Date(),
): GapNote {
  return {
    id: crypto.randomUUID(),
    owner,
    kind: input.kind,
    text: cleanText(input.text),
    page_ref: input.page_ref ? input.page_ref.slice(0, MAX_PAGE_REF) : null,
    quote: input.quote ? cleanText(input.quote, MAX_QUOTE) || null : null,
    priority: input.priority ?? 'medium',
    status: input.send ? 'sent' : 'draft',
    admin_note: null,
    resolved_ref: null,
    created_at: now.toISOString(),
    sent_at: input.send ? now.toISOString() : null,
    dirty: true,
    synced: false,
  };
}

/**
 * Merges the server's rows into the local list for one account. The server decides everything about a note that left the
 * draft stage; a draft with unsent local edits keeps the person's text. Notes that vanished from the server are removed
 * unless they were never uploaded.
 */
export function mergeServer(local: GapNote[], server: ServerGap[], userId: string): GapNote[] {
  const byId = new Map(server.map((s) => [s.id, s]));
  const out: GapNote[] = [];
  const seen = new Set<string>();
  for (const n of local) {
    if (n.owner !== userId) {
      out.push(n);
      continue;
    }
    const s = byId.get(n.id);
    seen.add(n.id);
    if (!s) {
      // never uploaded: keep. Uploaded before and gone now (deleted on another device): drop.
      if (!n.synced && !n.deleted) out.push(n);
      continue;
    }
    if (n.deleted) {
      out.push(n);
      continue;
    }
    if (n.dirty && s.status === 'draft') {
      out.push({ ...n, synced: true });
    } else {
      out.push(fromServer(s, userId));
    }
  }
  for (const s of server) if (!seen.has(s.id)) out.push(fromServer(s, userId));
  return out;
}

export function fromServer(s: ServerGap, owner: string): GapNote {
  return {
    id: s.id,
    owner,
    kind: s.kind,
    text: s.text,
    page_ref: s.page_ref,
    quote: s.quote,
    priority: s.priority,
    status: s.status,
    admin_note: s.admin_note,
    resolved_ref: s.resolved_ref,
    created_at: s.created_at,
    sent_at: s.sent_at,
    dirty: false,
    synced: true,
  };
}

export interface NoteFilter {
  query?: string;
  status?: GapStatus | 'all';
  kind?: GapKind | 'all';
}

export function filterNotes(notes: GapNote[], f: NoteFilter): GapNote[] {
  const q = (f.query ?? '').trim().toLowerCase();
  return notes.filter((n) => {
    if (n.deleted) return false;
    if (f.status && f.status !== 'all' && n.status !== f.status) return false;
    if (f.kind && f.kind !== 'all' && n.kind !== f.kind) return false;
    if (q && !`${n.text} ${n.quote ?? ''} ${n.page_ref ?? ''} ${n.admin_note ?? ''}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

// ----- search misses ("candidates") -----------------------------------------------------------------------------

export interface Candidate {
  q: string;
  n: number;
  last: string;
  owner: string | null;
}
const MAX_CANDIDATES = 40;

/** Adds one search miss for `owner`: the same query counts up instead of repeating. Oldest are dropped past 40. */
export function addCandidate(list: Candidate[], q: string, owner: string | null, now = new Date()): Candidate[] {
  const query = cleanText(q, 80);
  if (query.length < 2) return list;
  const key = query.toLowerCase();
  const hit = list.find((c) => c.owner === owner && c.q.toLowerCase() === key);
  const next = hit
    ? list.map((c) => (c === hit ? { ...c, n: c.n + 1, last: now.toISOString() } : c))
    : [...list, { q: query, n: 1, last: now.toISOString(), owner }];
  const mine = next.filter((c) => c.owner === owner).sort((a, b) => b.last.localeCompare(a.last));
  const drop = new Set(mine.slice(MAX_CANDIDATES));
  return next.filter((c) => !drop.has(c));
}

// ----- admin inbox helpers ------------------------------------------------------------------------------------------

/** A key that makes "what is a watermark?" and "What is watermark" the same. */
const STOP = new Set(['what', 'is', 'a', 'an', 'the', 'מה', 'זה', 'זו', 'הוא', 'היא', 'מהו', 'מהי']);

export function dupKey(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[֑-ׇ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(' ')
    .filter((w) => w && !STOP.has(w))
    .join(' ');
}

export interface InboxGroup {
  /** the item that stands for the group */
  head: InboxItem;
  members: InboxItem[];
  /** true when the server already records the grouping (dup_of), false for a suggestion from similar text */
  confirmed: boolean;
}

/**
 * Groups the inbox. Items the admin already merged (dup_of) stay together; the rest are grouped when their normalised
 * text is identical and they are the same kind, as a suggestion the admin can confirm with "merge".
 */
export function groupInbox(items: InboxItem[]): InboxGroup[] {
  const ids = new Set(items.map((i) => i.id));
  // confirmed groups: a head is an item that is not recorded as a duplicate of another item in the list
  const heads = items.filter((i) => !i.dup_of || !ids.has(i.dup_of));
  const groups: InboxGroup[] = heads.map((head) => ({ head, members: items.filter((m) => m.dup_of === head.id), confirmed: true }));
  // suggestions: lone heads with the same kind and the same normalised text
  const suggested = new Map<string, InboxGroup>();
  const out: InboxGroup[] = [];
  for (const g of groups) {
    const key = g.members.length === 0 ? dupKey(g.head.text) : '';
    const hit = key ? suggested.get(`${g.head.kind}:${key}`) : undefined;
    if (hit) {
      hit.members.push(g.head);
      hit.confirmed = false;
    } else {
      out.push(g);
      if (key) suggested.set(`${g.head.kind}:${key}`, g);
    }
  }
  return out;
}

const fence = (s: string) => s.replace(/\n+/g, ' ').trim();

/** The structured Markdown block Adir pastes to Claude for the monthly review round. */
export function toMarkdown(groups: InboxGroup[], today = new Date()): string {
  const day = today.toISOString().slice(0, 10);
  const lines: string[] = [`# מחברת חסרים: סבב עדכון ${day}`, '', `${groups.length} פריטים לסקירה. לכל פריט: סוג, עדיפות, מי כתב, מאיפה, והטקסט כפי שנכתב.`, ''];
  const rank = (g: InboxGroup) => PRIORITIES.indexOf(g.head.priority);
  for (const g of [...groups].sort((a, b) => rank(b) - rank(a))) {
    const h = g.head;
    const count = 1 + g.members.length;
    lines.push(`## ${KIND_LABEL[h.kind]} · עדיפות ${PRIORITY_LABEL[h.priority]}${count > 1 ? ` · ${count} פניות` : ''}`);
    lines.push(`- id: \`${h.id}\``);
    lines.push(`- סטטוס: ${STATUS_LABEL[h.status]}`);
    if (h.page_ref) lines.push(`- עמוד: \`${h.page_ref}\``);
    if (h.quote) lines.push(`- ציטוט: "${fence(h.quote)}"`);
    lines.push(`- טקסט: ${fence(h.text)}`);
    for (const m of g.members) lines.push(`  - עוד פנייה (@${m.username}${m.page_ref ? `, \`${m.page_ref}\`` : ''}): ${fence(m.text)}`);
    if (h.admin_note) lines.push(`- הערת מנהל: ${fence(h.admin_note)}`);
    lines.push('');
  }
  return lines.join('\n');
}

/** Turns an English name into a glossary id (kebab-case, ASCII). Returns '' when nothing usable is left. */
export function termIdOf(en: string): string {
  return en
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const yaml = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** A glossary stub file proposal (course/glossary/terms/<id>.yaml, status: stub). WS-D completes stubs. */
export function glossaryStub(f: { id: string; en: string; he: string; asked: string }): string {
  return [
    `id: ${f.id}`,
    `en: ${yaml(f.en)}`,
    `he: ${yaml(f.he)}`,
    'kind: term',
    'domains:',
    '- cross',
    'tier: 2',
    'icon: null',
    'aliases: []',
    `short: ${yaml(`מונח שהתבקש בסבב מחברת חסרים. ההסבר ייכתב: ${fence(f.asked).slice(0, 120)}`)}`,
    'status: stub',
    '',
  ].join('\n');
}
