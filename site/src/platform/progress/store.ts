import { useSyncExternalStore } from 'react';
import type { ProgressKind } from '../types';
import { ProgressQueue, type KeyValueStorage } from './queue';
import { fromEvents, localStreak, type LocalProgress } from './local';

function browserStorage(): KeyValueStorage {
  try {
    const s = globalThis.localStorage;
    s.getItem('atlas.probe');
    return s;
  } catch {
    // blocked storage (some private modes): fall back to memory, the site still works for this tab
    const m = new Map<string, string>();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
  }
}

/** The single queue of this browser. */
export const queue = new ProgressQueue(browserStorage());

const listeners = new Set<() => void>();
let version = 0;
export function notifyProgress(): void {
  version++;
  listeners.forEach((l) => l());
}
export function subscribeProgress(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** The id of the signed-in user, kept in sync by the auth store. Events are tagged with it. */
let currentUser: string | null = null;
export const setProgressOwner = (id: string | null) => {
  currentUser = id;
};

/**
 * Records one progress event. Always safe to call: it only appends to the local queue, the sync controller sends it
 * when it can. Features call this and never talk to the server about progress.
 */
export function track(kind: ProgressKind, refId: string | null, payload: Record<string, unknown> = {}): void {
  queue.add({ kind, ref_id: refId, payload, owner: currentUser });
  notifyProgress();
}

/** Number of events not yet confirmed by the server (for a small "syncing" hint). */
export function usePendingCount(): number {
  return useSyncExternalStore(subscribeProgress, () => queue.size(), () => 0);
}

let cache: { v: number; value: LocalProgress & { streak: number } } | null = null;
/** Progress computed from the events still on this device; complete for anonymous visitors. */
export function useLocalProgress(): LocalProgress & { streak: number } {
  return useSyncExternalStore(
    subscribeProgress,
    () => {
      if (!cache || cache.v !== version) {
        const base = fromEvents(queue.all());
        cache = { v: version, value: { ...base, streak: localStreak(base.days, new Date().toISOString().slice(0, 10)) } };
      }
      return cache.value;
    },
    () => ({ lessons: {}, problems: {}, minutes: 0, days: [], streak: 0 }),
  );
}
