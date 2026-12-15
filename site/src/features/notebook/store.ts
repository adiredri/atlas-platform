import { useSyncExternalStore } from 'react';
import { supabase } from '@/platform/client';
import { subscribeChanges } from '@/platform/realtime';
import {
  addCandidate,
  cleanText,
  mergeServer,
  newNote,
  type Candidate,
  type GapKind,
  type GapNote,
  type GapPriority,
  type ServerGap,
} from './model';

const KEY = 'atlas.notebook.v1';

interface Persisted {
  notes: GapNote[];
  candidates: Candidate[];
}
interface Snapshot extends Persisted {
  userId: string | null;
  syncing: boolean;
  /** last sync problem for the page to mention ("offline", "limit") */
  problem: 'offline' | 'rate' | null;
}

function browserStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  try {
    const s = globalThis.localStorage;
    s.getItem('atlas.probe');
    return s;
  } catch {
    const m = new Map<string, string>();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
  }
}
const storage = browserStorage();

function load(): Persisted {
  try {
    const raw = storage.getItem(KEY);
    const o = raw ? (JSON.parse(raw) as Partial<Persisted>) : {};
    return {
      notes: Array.isArray(o.notes) ? o.notes.filter((n) => n && typeof n.id === 'string' && typeof n.text === 'string') : [],
      candidates: Array.isArray(o.candidates) ? o.candidates.filter((c) => c && typeof c.q === 'string') : [],
    };
  } catch {
    return { notes: [], candidates: [] };
  }
}

let snap: Snapshot = { ...load(), userId: null, syncing: false, problem: null };
const listeners = new Set<() => void>();

function set(patch: Partial<Snapshot>, persist = true) {
  snap = { ...snap, ...patch };
  if (persist) {
    try {
      storage.setItem(KEY, JSON.stringify({ notes: snap.notes, candidates: snap.candidates } satisfies Persisted));
    } catch {
      /* storage full or blocked: the notebook keeps working for this visit */
    }
  }
  listeners.forEach((l) => l());
}

export function useNotebook() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snap,
    () => snap,
  );
}
export const getNotebook = () => snap;

/** The notes the current person may see on this device: their own, or the anonymous ones while signed out. */
export const visibleNotes = (s: Snapshot): GapNote[] => s.notes.filter((n) => !n.deleted && n.owner === s.userId);
export const visibleCandidates = (s: Snapshot): Candidate[] =>
  s.candidates.filter((c) => c.owner === s.userId).sort((a, b) => b.last.localeCompare(a.last));

// ----- writing ---------------------------------------------------------------------------------------------------

export function addNote(input: { kind: GapKind; text: string; page_ref?: string | null; quote?: string | null; priority?: GapPriority; send?: boolean }): GapNote {
  const note = newNote(input, snap.userId);
  set({ notes: [...snap.notes, note] });
  scheduleSync(400);
  return note;
}

/** Edits a draft. Sent notes are the admin's and cannot be edited. */
export function updateNote(id: string, patch: Partial<Pick<GapNote, 'kind' | 'text' | 'priority'>>): void {
  set({
    notes: snap.notes.map((n) =>
      n.id === id && n.status === 'draft'
        ? { ...n, ...patch, text: patch.text === undefined ? n.text : cleanText(patch.text), dirty: true, error: undefined }
        : n,
    ),
  });
  scheduleSync(1500);
}

export function sendNote(id: string): void {
  set({
    notes: snap.notes.map((n) =>
      n.id === id && n.status === 'draft' ? { ...n, status: 'sent', sent_at: new Date().toISOString(), dirty: true, error: undefined } : n,
    ),
  });
  scheduleSync(300);
}

/** Drafts and rejected notes can be deleted. A note that never reached the server just disappears. */
export function deleteNote(id: string): void {
  const n = snap.notes.find((x) => x.id === id);
  if (!n || (n.status !== 'draft' && n.status !== 'rejected')) return;
  if (!n.synced) set({ notes: snap.notes.filter((x) => x.id !== id) });
  else set({ notes: snap.notes.map((x) => (x.id === id ? { ...x, deleted: true, dirty: true } : x)) });
  scheduleSync(300);
}

// ----- search misses ---------------------------------------------------------------------------------------------

export function logSearchMiss(query: string): void {
  set({ candidates: addCandidate(snap.candidates, query, snap.userId) });
}
export function dismissCandidate(q: string): void {
  set({ candidates: snap.candidates.filter((c) => !(c.owner === snap.userId && c.q === q)) });
}
/** Turns a search miss into a draft term note and removes it from the candidates. */
export function promoteCandidate(q: string): GapNote {
  dismissCandidate(q);
  return addNote({ kind: 'term', text: `חיפשתי "${q}" ולא מצאתי.`, page_ref: null });
}

// ----- sync ------------------------------------------------------------------------------------------------------

let timer: ReturnType<typeof setTimeout> | undefined;
let running = false;
let again = false;
let failures = 0;

function scheduleSync(ms: number) {
  clearTimeout(timer);
  if (!snap.userId) return;
  timer = setTimeout(() => void syncNow(), ms);
}

const NOTE_COLUMNS = 'id, user_id, kind, text, page_ref, quote, priority, status, admin_note, resolved_ref, created_at, sent_at';

/** Pushes what changed on this device, then pulls the server's view. Safe to call any time; one run at a time. */
export async function syncNow(): Promise<void> {
  const me = snap.userId;
  if (!me) return;
  if (running) {
    again = true;
    return;
  }
  running = true;
  set({ syncing: true }, false);
  let problem: Snapshot['problem'] = null;
  try {
    // 1. push
    for (const n of snap.notes.filter((x) => x.owner === me && x.dirty)) {
      if (n.deleted) {
        const { error } = await supabase.from('gap_notes').delete().eq('id', n.id);
        if (error && !isNetwork(error)) {
          // refused (e.g. it was sent from another device meanwhile): stop trying, the pull below restores the truth
          set({ notes: snap.notes.map((x) => (x.id === n.id ? { ...x, deleted: false, dirty: false } : x)) });
        } else if (error) {
          problem = 'offline';
          break;
        } else {
          set({ notes: snap.notes.filter((x) => x.id !== n.id) });
        }
        continue;
      }
      if (n.error) continue;
      const row = { kind: n.kind, text: n.text, page_ref: n.page_ref, quote: n.quote, priority: n.priority, status: n.status === 'sent' ? 'sent' : 'draft' };
      let error;
      if (n.synced) {
        // a draft that was sent from this device: one update does both the edit and the send
        ({ error } = await supabase.from('gap_notes').update(row).eq('id', n.id));
      } else {
        ({ error } = await supabase.from('gap_notes').insert({ id: n.id, ...row }));
        // the same insert arrived twice (a retry after a lost answer): it is already there, push the edit instead
        if (error?.code === '23505') ({ error } = await supabase.from('gap_notes').update(row).eq('id', n.id));
      }
      if (!error) {
        set({ notes: snap.notes.map((x) => (x.id === n.id ? { ...x, synced: true, dirty: x.text !== n.text || x.status !== n.status || x.kind !== n.kind || x.priority !== n.priority } : x)) });
      } else if (isNetwork(error)) {
        problem = 'offline';
        break;
      } else if (/gap_rate_limited/.test(error.message)) {
        problem = 'rate';
        break;
      } else {
        const code = /gap_too_many/.test(error.message) ? 'too_many' : 'invalid';
        set({ notes: snap.notes.map((x) => (x.id === n.id ? { ...x, error: code } : x)) });
      }
    }
    // 2. pull
    if (!problem) {
      const { data, error } = await supabase.from('gap_notes').select(NOTE_COLUMNS).order('created_at', { ascending: true }).limit(500);
      if (error) problem = 'offline';
      else if (snap.userId === me) set({ notes: mergeServer(snap.notes, (data ?? []) as ServerGap[], me) });
    }
    failures = problem ? failures + 1 : 0;
  } catch {
    problem = 'offline';
    failures++;
  } finally {
    running = false;
    set({ syncing: false, problem }, false);
  }
  if (problem) scheduleSync(Math.min(5 * 60_000, 4_000 * 2 ** Math.min(failures, 6)));
  else if (again || snap.notes.some((n) => n.owner === me && n.dirty && !n.error)) {
    again = false;
    scheduleSync(500);
  }
}

function isNetwork(e: { message: string; code?: string }): boolean {
  return /fetch|network|timeout|Failed to/i.test(e.message) && !e.code;
}

let started = false;
let stopRealtime: (() => void) | null = null;

function onUser(next: string | null) {
  if (next === snap.userId) return;
  stopRealtime?.();
  stopRealtime = null;
  clearTimeout(timer);
  if (next) {
    // notes and search misses written before signing in belong to this person from now on
    set({
      userId: next,
      notes: snap.notes.map((n) => (n.owner === null ? { ...n, owner: next, dirty: true } : n)),
      candidates: snap.candidates.map((c) => (c.owner === null ? { ...c, owner: next } : c)),
    });
    stopRealtime = subscribeChanges('gap_notes', () => scheduleSync(300), { filter: `user_id=eq.${next}` });
    void syncNow();
  } else {
    set({ userId: null, problem: null }, false);
  }
}

/** Follows the session and keeps the notebook in step. Called once from the manifest. */
export function startNotebookSync(): void {
  if (started) return;
  started = true;
  supabase.auth.onAuthStateChange((_e, session) => {
    const id = session?.user.id ?? null;
    queueMicrotask(() => onUser(id));
  });
  void supabase.auth.getSession().then(({ data }) => onUser(data.session?.user.id ?? null));
  window.addEventListener('online', () => scheduleSync(300));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && scheduleSync(800));
  setInterval(() => void syncNow(), 120_000);
}

