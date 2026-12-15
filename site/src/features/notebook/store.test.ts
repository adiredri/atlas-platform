import { beforeEach, describe, expect, it, vi } from 'vitest';

type Result = { error: { message: string; code?: string } | null; data?: unknown };

/** A tiny stand-in for the Supabase client: each table call returns what the test queued, and is recorded. */
function fakeClient(opts: { userId: string | null; insert?: () => Result; update?: () => Result; select?: () => Result }) {
  const calls: Array<{ op: string; table: string; arg?: unknown; id?: string }> = [];
  /** what the "server" holds: every accepted insert, returned by the next select */
  const rows: Array<Record<string, unknown>> = [];
  const eq = (op: string, table: string, arg: unknown, res: () => Result) => ({
    eq: async (_col: string, id: string) => {
      calls.push({ op, table, arg, id });
      return res();
    },
  });
  const client = {
    auth: {
      onAuthStateChange: vi.fn(),
      getSession: async () => ({ data: { session: opts.userId ? { user: { id: opts.userId } } : null } }),
    },
    from: (table: string) => ({
      insert: async (arg: unknown) => {
        calls.push({ op: 'insert', table, arg });
        const res = (opts.insert ?? (() => ({ error: null })))();
        if (!res.error) rows.push({ ...(arg as object), user_id: opts.userId, admin_note: null, resolved_ref: null, created_at: '2026-12-15T10:00:00Z' });
        return res;
      },
      update: (arg: unknown) => eq('update', table, arg, opts.update ?? (() => ({ error: null }))),
      delete: () => eq('delete', table, undefined, () => ({ error: null })),
      select: () => ({
        order: () => ({
          limit: async () => {
            calls.push({ op: 'select', table });
            return (opts.select ?? (() => ({ error: null, data: rows })))();
          },
        }),
      }),
    }),
  };
  return { client, calls, rows };
}

async function boot(opts: Parameters<typeof fakeClient>[0]) {
  vi.resetModules();
  const fake = fakeClient(opts);
  vi.doMock('@/platform/client', () => ({ supabase: fake.client }));
  vi.doMock('@/platform/realtime', () => ({ subscribeChanges: () => () => {} }));
  const store = await import('./store');
  return { store, ...fake };
}
const settle = () => new Promise((r) => setTimeout(r, 20));

describe('notebook store', () => {
  beforeEach(() => localStorage.clear());

  it('keeps notes written while signed out and uploads them after sign-in', async () => {
    const { store, calls } = await boot({ userId: 'u1' });
    const note = store.addNote({ kind: 'term', text: 'what is a watermark?', page_ref: '/lesson/m05-l3', send: true });
    expect(store.getNotebook().notes[0]).toMatchObject({ owner: null, dirty: true, status: 'sent' });
    store.startNotebookSync();
    await settle();
    const insert = calls.find((c) => c.op === 'insert');
    expect(insert?.table).toBe('gap_notes');
    expect(insert?.arg).toMatchObject({ id: note.id, kind: 'term', status: 'sent', page_ref: '/lesson/m05-l3' });
    // the server row that comes back replaces the local copy and the pending flag clears
    expect(store.getNotebook().notes[0]).toMatchObject({ owner: 'u1', synced: true });
  });

  it('shows each person only their own notes on a shared device', async () => {
    const { store } = await boot({ userId: null });
    store.addNote({ kind: 'idea', text: 'anonymous note' });
    expect(store.visibleNotes(store.getNotebook())).toHaveLength(1);
    store.startNotebookSync();
    await settle();
    expect(store.visibleNotes(store.getNotebook())).toHaveLength(1);
  });

  it('treats an insert that already happened (a retry) as done and pushes the edit instead', async () => {
    // the first attempt reached the server but its answer was lost: the row is there, the retry gets 23505
    const { store, calls, rows } = await boot({ userId: 'u1', insert: () => ({ error: { message: 'duplicate key', code: '23505' } }) });
    const preset = store.addNote({ kind: 'bug', text: 'typo' });
    rows.push({ id: preset.id, user_id: 'u1', kind: 'bug', text: 'typo', page_ref: null, quote: null, priority: 'medium', status: 'draft', admin_note: null, resolved_ref: null, created_at: '2026-12-15T10:00:00Z', sent_at: null });
    store.startNotebookSync();
    await settle();
    expect(calls.some((c) => c.op === 'update' && c.table === 'gap_notes')).toBe(true);
    expect(store.getNotebook().notes[0]?.synced).toBe(true);
  });

  it('keeps the note and reports offline when the network fails', async () => {
    const { store } = await boot({ userId: 'u1', insert: () => ({ error: { message: 'TypeError: Failed to fetch' } }) });
    store.addNote({ kind: 'topic', text: 'spark streaming' });
    store.startNotebookSync();
    await settle();
    const s = store.getNotebook();
    expect(s.problem).toBe('offline');
    expect(s.notes[0]).toMatchObject({ dirty: true, synced: false });
  });

  it('marks a note the server refuses for good, and does not retry it', async () => {
    const { store, calls } = await boot({ userId: 'u1', insert: () => ({ error: { message: 'new row violates check constraint', code: '23514' } }) });
    store.addNote({ kind: 'term', text: 'x' });
    store.startNotebookSync();
    await settle();
    expect(store.getNotebook().notes[0]?.error).toBe('invalid');
    const inserts = calls.filter((c) => c.op === 'insert').length;
    await store.syncNow();
    expect(calls.filter((c) => c.op === 'insert').length).toBe(inserts);
  });

  it('only a draft can be edited or sent; a sent note is left alone', async () => {
    const { store } = await boot({ userId: null });
    const n = store.addNote({ kind: 'idea', text: 'one' });
    store.updateNote(n.id, { text: 'two' });
    expect(store.getNotebook().notes[0]?.text).toBe('two');
    store.sendNote(n.id);
    expect(store.getNotebook().notes[0]?.status).toBe('sent');
    store.updateNote(n.id, { text: 'three' });
    expect(store.getNotebook().notes[0]?.text).toBe('two');
    store.deleteNote(n.id);
    expect(store.getNotebook().notes).toHaveLength(1);
  });

  it('deleting a draft that never reached the server just removes it', async () => {
    const { store } = await boot({ userId: null });
    const n = store.addNote({ kind: 'idea', text: 'draft' });
    store.deleteNote(n.id);
    expect(store.getNotebook().notes).toHaveLength(0);
  });

  it('logs search misses per person and turns one into a draft', async () => {
    const { store } = await boot({ userId: null });
    store.logSearchMiss('delta lake');
    store.logSearchMiss('delta lake');
    expect(store.visibleCandidates(store.getNotebook())).toMatchObject([{ q: 'delta lake', n: 2 }]);
    const n = store.promoteCandidate('delta lake');
    expect(n.kind).toBe('term');
    expect(n.text).toContain('delta lake');
    expect(store.visibleCandidates(store.getNotebook())).toHaveLength(0);
  });
});
