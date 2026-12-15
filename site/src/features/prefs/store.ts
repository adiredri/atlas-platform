import { useSyncExternalStore } from 'react';
import { supabase } from '@/platform/client';
import { applyPrefs, DEFAULT_PREFS, readStored, sanitizePrefs, writeStored, type KV, type Prefs } from './prefs';

function browserStorage(): KV {
  try {
    const s = globalThis.localStorage;
    s.getItem('atlas.probe');
    return s;
  } catch {
    const m = new Map<string, string>();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
  }
}

const kv = browserStorage();
const first = readStored(kv);
let state: Prefs = first.prefs;
/** when the person last changed a preference; 0 = never (then the server's copy, if any, wins) */
let changedAt = first.t;

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Applies the stored preferences right away (the head script already did this before paint; this covers its absence). */
export function initPrefs(): void {
  applyPrefs(state);
}

export const getPrefs = () => state;
export function usePrefs(): Prefs {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => DEFAULT_PREFS,
  );
}

function commit(next: Prefs, t: number, push: boolean) {
  state = next;
  changedAt = t;
  applyPrefs(state);
  writeStored(kv, state, changedAt);
  emit();
  if (push) scheduleSync();
}

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): void {
  if (state[key] === value) return;
  commit({ ...state, [key]: value }, Date.now(), true);
}
export const resetPrefs = () => commit(DEFAULT_PREFS, Date.now(), true);

// ----- sync with the account ----------------------------------------------------------------------------------

let userId: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let busy = false;

function scheduleSync() {
  clearTimeout(timer);
  if (!userId) return;
  timer = setTimeout(() => void syncNow(), 900);
}

/** One round: the newer side wins. The server's own clock stamps its row, and we adopt that stamp after pushing. */
export async function syncNow(): Promise<void> {
  const me = userId;
  if (!me || busy) return;
  busy = true;
  try {
    const { data, error } = await supabase.from('user_preferences').select('preferences, updated_at').maybeSingle();
    if (error || userId !== me) return;
    const serverT = data ? Date.parse(data.updated_at as string) : 0;
    if (data && serverT > changedAt) {
      commit(sanitizePrefs(data.preferences), serverT, false);
      return;
    }
    if (changedAt > serverT) {
      const { data: saved, error: err } = await supabase
        .from('user_preferences')
        .upsert({ preferences: state }, { onConflict: 'user_id' })
        .select('updated_at')
        .maybeSingle();
      if (!err && saved && userId === me) {
        changedAt = Date.parse(saved.updated_at as string);
        writeStored(kv, state, changedAt);
      }
    }
  } finally {
    busy = false;
  }
}

let started = false;
/** Follows the session: sync when someone signs in, stop when they leave. Called once from the manifest. */
export function startPrefsSync(): void {
  if (started) return;
  started = true;
  supabase.auth.onAuthStateChange((_event, session) => {
    const next = session?.user.id ?? null;
    queueMicrotask(() => {
      if (next === userId) return;
      userId = next;
      clearTimeout(timer);
      if (next) void syncNow();
    });
  });
  void supabase.auth.getSession().then(({ data }) => {
    userId = data.session?.user.id ?? null;
    if (userId) void syncNow();
  });
  window.addEventListener('online', () => scheduleSync());
}
