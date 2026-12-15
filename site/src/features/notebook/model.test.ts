import { describe, expect, it } from 'vitest';
import {
  addCandidate,
  cleanText,
  dupKey,
  filterNotes,
  glossaryStub,
  groupInbox,
  mergeServer,
  newNote,
  pageRefOf,
  termIdOf,
  textProblem,
  toMarkdown,
  type GapNote,
  type InboxItem,
  type ServerGap,
} from './model';

const server = (id: string, over: Partial<ServerGap> = {}): ServerGap => ({
  id, user_id: 'u1', kind: 'term', text: 'x', page_ref: null, quote: null, priority: 'medium', status: 'sent',
  admin_note: null, resolved_ref: null, created_at: '2026-12-15T10:00:00Z', sent_at: '2026-12-15T10:00:00Z', ...over,
});
const local = (id: string, over: Partial<GapNote> = {}): GapNote => ({ ...newNote({ kind: 'term', text: 'x' }, 'u1'), id, ...over });
const item = (id: string, over: Partial<InboxItem> = {}): InboxItem => ({ ...server(id), username: 'alice', display_name: 'Alice', dup_of: null, ...over });

describe('text rules', () => {
  it('cleanText drops control characters, normalises newlines and clamps', () => {
    expect(cleanText('  a\u0001b\r\nc  ')).toBe('ab\nc');
    expect(cleanText('x'.repeat(2000))).toHaveLength(1000);
    expect(cleanText('abcdef', 3)).toBe('abc');
  });
  it('textProblem asks for text and refuses too much', () => {
    expect(textProblem('   ')).toMatch(/כתוב/);
    expect(textProblem('a'.repeat(1001))).toMatch(/1000/);
    expect(textProblem('what is a watermark?')).toBeNull();
  });
  it('pageRefOf keeps site paths only', () => {
    expect(pageRefOf('/lesson/m05-l3', '#intro')).toBe('/lesson/m05-l3#intro');
    expect(pageRefOf('//evil.example')).toBeNull();
    expect(pageRefOf('https://evil.example')).toBeNull();
    expect(pageRefOf('/a b')).toBeNull();
    expect(pageRefOf('/' + 'a'.repeat(400))).toBeNull();
  });
});

describe('newNote', () => {
  it('makes a draft that needs syncing, or a sent note when asked', () => {
    const d = newNote({ kind: 'idea', text: ' hello ' }, null);
    expect(d).toMatchObject({ status: 'draft', text: 'hello', dirty: true, synced: false, owner: null, sent_at: null, priority: 'medium' });
    const s = newNote({ kind: 'bug', text: 'oops', send: true, quote: ' q ' }, 'u1');
    expect(s.status).toBe('sent');
    expect(s.sent_at).not.toBeNull();
    expect(s.quote).toBe('q');
    expect(s.id).not.toBe(d.id);
  });
});

describe('mergeServer', () => {
  it('adds notes that exist only on the server (another device)', () => {
    const out = mergeServer([], [server('a')], 'u1');
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: 'a', owner: 'u1', synced: true, dirty: false });
  });
  it('lets the server decide once a note left the draft stage', () => {
    const l = local('a', { status: 'sent', dirty: true, synced: true });
    const out = mergeServer([l], [server('a', { status: 'added', resolved_ref: '/term/x', admin_note: 'ok' })], 'u1');
    expect(out[0]).toMatchObject({ status: 'added', resolved_ref: '/term/x', admin_note: 'ok', dirty: false });
  });
  it('keeps unsent local edits of a draft', () => {
    const l = local('a', { text: 'my new text', status: 'draft', dirty: true, synced: true });
    const out = mergeServer([l], [server('a', { status: 'draft', text: 'old' })], 'u1');
    expect(out[0]).toMatchObject({ text: 'my new text', dirty: true });
  });
  it('keeps a note that was never uploaded, and drops one deleted on another device', () => {
    const never = local('n', { synced: false });
    const gone = local('g', { synced: true, dirty: false });
    const out = mergeServer([never, gone], [], 'u1');
    expect(out.map((n) => n.id)).toEqual(['n']);
  });
  it('keeps a pending local deletion', () => {
    const del = local('d', { deleted: true, dirty: true, synced: true, status: 'draft' });
    expect(mergeServer([del], [server('d', { status: 'draft' })], 'u1')[0]?.deleted).toBe(true);
  });
  it('does not touch notes of another account', () => {
    const other = local('o', { owner: 'u2' });
    expect(mergeServer([other], [], 'u1')).toEqual([other]);
  });
});

describe('filterNotes', () => {
  const notes = [local('1', { text: 'watermark', status: 'draft' }), local('2', { text: 'lineage', kind: 'unclear', status: 'sent' }), local('3', { text: 'gone', deleted: true })];
  it('filters by status, kind and text, and hides deleted notes', () => {
    expect(filterNotes(notes, {}).map((n) => n.id)).toEqual(['1', '2']);
    expect(filterNotes(notes, { status: 'sent' }).map((n) => n.id)).toEqual(['2']);
    expect(filterNotes(notes, { kind: 'unclear' }).map((n) => n.id)).toEqual(['2']);
    expect(filterNotes(notes, { query: 'WATER' }).map((n) => n.id)).toEqual(['1']);
  });
});

describe('search-miss candidates', () => {
  it('counts a repeated miss instead of repeating it, per account', () => {
    let c = addCandidate([], 'Watermark', 'u1');
    c = addCandidate(c, 'watermark', 'u1');
    c = addCandidate(c, 'watermark', 'u2');
    expect(c.filter((x) => x.owner === 'u1')).toMatchObject([{ q: 'Watermark', n: 2 }]);
    expect(c.filter((x) => x.owner === 'u2')).toHaveLength(1);
  });
  it('ignores one-letter queries and keeps at most 40 per account', () => {
    expect(addCandidate([], 'a', null)).toEqual([]);
    let c = [] as ReturnType<typeof addCandidate>;
    for (let i = 0; i < 50; i++) c = addCandidate(c, `query ${i}`, null, new Date(2026, 11, 15, 10, i));
    expect(c).toHaveLength(40);
    expect(c.some((x) => x.q === 'query 49')).toBe(true);
    expect(c.some((x) => x.q === 'query 0')).toBe(false);
  });
});

describe('admin inbox', () => {
  it('dupKey makes the same question look the same', () => {
    expect(dupKey('What is a watermark?')).toBe(dupKey('watermark'));
    expect(dupKey('מה זה סימן מים')).toBe(dupKey('סימן מים?'));
  });

  it('keeps confirmed duplicates under their head and suggests merging similar loners', () => {
    const items = [
      item('h', { text: 'what is a watermark?' }),
      item('m', { text: 'watermark?', dup_of: 'h', username: 'bob' }),
      item('s1', { text: 'Idempotency', kind: 'term' }),
      item('s2', { text: 'idempotency?', kind: 'term', username: 'carol' }),
      item('s3', { text: 'idempotency', kind: 'idea' }),
    ];
    const groups = groupInbox(items);
    const h = groups.find((g) => g.head.id === 'h');
    expect(h?.members.map((m) => m.id)).toEqual(['m']);
    expect(h?.confirmed).toBe(true);
    const s = groups.find((g) => g.head.id === 's1');
    expect(s?.members.map((m) => m.id)).toEqual(['s2']);
    expect(s?.confirmed).toBe(false);
    // a different kind is never suggested as a duplicate
    expect(groups.some((g) => g.head.id === 's3')).toBe(true);
    expect(groups).toHaveLength(3);
  });

  it('an item whose head is not in the list stands alone', () => {
    expect(groupInbox([item('x', { dup_of: 'missing' })])).toHaveLength(1);
  });

  it('exports a structured Markdown block, high priority first, one line per field', () => {
    const groups = groupInbox([
      item('low', { text: 'minor', priority: 'low' }),
      item('hi', { text: 'urgent\nsecond line', priority: 'high', page_ref: '/lesson/m05-l3', quote: 'a "quote"' }),
    ]);
    const md = toMarkdown(groups, new Date('2026-12-15T10:00:00Z'));
    expect(md.startsWith('# מחברת חסרים: סבב עדכון 2026-12-15')).toBe(true);
    expect(md.indexOf('urgent second line')).toBeLessThan(md.indexOf('minor'));
    expect(md).toContain('- עמוד: `/lesson/m05-l3`');
    expect(md).toContain('- ציטוט: "a "quote""');
  });
});

describe('glossary stub', () => {
  it('termIdOf makes a kebab id and refuses names with no usable letters', () => {
    expect(termIdOf('Watermark (streaming)')).toBe('watermark-streaming');
    expect(termIdOf('דאטה')).toBe('');
  });
  it('writes a stub that matches the term schema fields', () => {
    const y = glossaryStub({ id: 'watermark', en: "It's a Watermark", he: 'סימן מים', asked: 'what is a watermark?\nplease' });
    expect(y).toContain('id: watermark');
    expect(y).toContain("en: 'It''s a Watermark'");
    expect(y).toContain('status: stub');
    expect(y).toContain('domains:\n- cross');
    expect(y).not.toMatch(/please\n.*please/);
    expect(y).toMatch(/short: '.*[א-ת]/);
  });
});
