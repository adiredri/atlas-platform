import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/platform/auth/store';
import { subscribeChanges } from '@/platform/realtime';
import { listFriendships, loadPeople, loadVisibility } from './api';
import { splitFriendships, type FriendLists } from './lib/friends';
import type { FriendshipRow, Person } from './types';

export type Query<T> = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; value: T };

/**
 * Loads `load()` again whenever `key` or `version` changes. A result of an older key is never shown for a new one, and state is set
 * only from the promise callbacks, so the effect body itself never sets state.
 */
export function useQuery<T>(key: string, load: () => Promise<T>, version = 0): Query<T> & { reload: () => void } {
  const [settled, setSettled] = useState<{ id: string; value?: T; failed?: boolean } | null>(null);
  const [bump, setBump] = useState(0);
  const id = `${key}#${version}#${bump}`;
  useEffect(() => {
    let live = true;
    load().then(
      (value) => live && setSettled({ id, value }),
      () => live && setSettled({ id, failed: true }),
    );
    return () => {
      live = false;
    };
    // `load` is a function of `key`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const reload = useCallback(() => setBump((n) => n + 1), []);
  // keep showing the previous data of the same key while a reload runs: the page must not flash a skeleton on every realtime event
  const sameKey = settled && settled.id.startsWith(`${key}#`);
  if (!settled || !sameKey) return { status: 'loading', reload };
  if (settled.failed) return { status: 'failed', reload };
  return { status: 'ready', value: settled.value as T, reload };
}

/** Calls `onChange` whenever a row of `table` that the viewer may read changes. */
export function useRealtime(table: string, onChange: () => void, filter?: string, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    return subscribeChanges(table, onChange, filter ? { filter } : {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, filter, enabled]);
}

export interface Friends {
  me: string | null;
  signedIn: boolean;
  status: 'loading' | 'failed' | 'ready';
  rows: FriendshipRow[];
  lists: FriendLists;
  /** everyone I need to show a name for: me, my friends and pending requests */
  people: Map<string, Person>;
  /** what each friend lets me see; friends who are missing hide everything */
  visibility: Map<string, 'all' | 'summary' | 'none'>;
  reload: () => void;
}

const EMPTY: FriendLists = { friends: [], incoming: [], outgoing: [] };

/** The signed-in person's friendships, with names, kept fresh by realtime. */
export function useFriends(): Friends {
  const auth = useAuth();
  const me = auth.status === 'authed' ? auth.userId : null;
  const [tick, setTick] = useState(0);
  useRealtime('friendships', () => setTick((n) => n + 1), undefined, Boolean(me));
  const q = useQuery(
    `friends:${me ?? ''}`,
    async () => {
      if (!me) return { rows: [] as FriendshipRow[], people: [] as Person[], visibility: new Map<string, 'all' | 'summary' | 'none'>() };
      const rows = await listFriendships();
      const lists = splitFriendships(rows, me);
      const ids = [me, ...lists.friends, ...lists.incoming.map((r) => r.requester), ...lists.outgoing.map((r) => r.addressee)];
      const [people, visibility] = await Promise.all([loadPeople(ids), loadVisibility(lists.friends)]);
      return { rows, people, visibility };
    },
    tick,
  );
  const reload = q.reload;
  return useMemo<Friends>(() => {
    if (!me || q.status !== 'ready') return { me, signedIn: Boolean(me), status: !me ? 'ready' : q.status, rows: [], lists: EMPTY, people: new Map(), visibility: new Map(), reload };
    return {
      me,
      signedIn: true,
      status: 'ready',
      rows: q.value.rows,
      lists: splitFriendships(q.value.rows, me),
      people: new Map(q.value.people.map((p) => [p.id, p])),
      visibility: q.value.visibility,
      reload,
    };
  }, [me, q, reload]);
}

const nameCache = new Map<string, Person>();
/** Names of some people (authors of messages, partners), fetched once each and kept for the visit. */
export function usePeople(ids: readonly string[]): Map<string, Person> {
  const key = useMemo(() => [...new Set(ids)].sort().join(','), [ids]);
  const q = useQuery(`people:${key}`, async () => {
    const missing = key ? key.split(',').filter((id) => !nameCache.has(id)) : [];
    if (missing.length) for (const p of await loadPeople(missing)) nameCache.set(p.id, p);
    return key ? key.split(',').flatMap((id) => (nameCache.has(id) ? [nameCache.get(id)!] : [])) : [];
  });
  return useMemo(() => new Map((q.status === 'ready' ? q.value : []).map((p) => [p.id, p])), [q]);
}
