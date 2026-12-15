import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/platform/client';
import { subscribeChanges } from '@/platform/realtime';
import { useAuth } from '@/platform/auth/store';
import type { NotificationRow } from '@/platform/types';

/** Who did it and, for a reply, where the thread lives, so the bell can say "from Dana" and open the right page. */
export interface NotificationExtras {
  actors: Record<string, { name: string; username: string }>;
  threads: Record<string, { kind: 'content' | 'direct'; ref_kind: string | null; ref_id: string | null }>;
}
const NO_EXTRAS: NotificationExtras = { actors: {}, threads: {} };

async function fetchExtras(rows: NotificationRow[]): Promise<NotificationExtras> {
  const actorIds = [...new Set(rows.map((r) => r.actor_id).filter((x): x is string => !!x))];
  const threadIds = [...new Set(rows.filter((r) => r.kind === 'reply' && typeof r.ref.thread_id === 'string').map((r) => r.ref.thread_id as string))];
  const [p, t] = await Promise.all([
    actorIds.length ? supabase.from('profiles').select('id, username, display_name').in('id', actorIds) : Promise.resolve({ data: [] }),
    threadIds.length ? supabase.from('threads').select('id, kind, ref_kind, ref_id').in('id', threadIds) : Promise.resolve({ data: [] }),
  ]);
  return {
    actors: Object.fromEntries(((p.data ?? []) as Array<{ id: string; username: string; display_name: string }>).map((x) => [x.id, { name: x.display_name || x.username, username: x.username }])),
    threads: Object.fromEntries(((t.data ?? []) as Array<{ id: string; kind: 'content' | 'direct'; ref_kind: string | null; ref_id: string | null }>).map((x) => [x.id, x])),
  };
}

const fetchLatest = () =>
  supabase.from('notifications').select('id, kind, actor_id, ref, read_at, created_at').order('created_at', { ascending: false }).limit(20);

/** The latest 20 notifications of the signed-in user, kept fresh by realtime. */
export function useNotifications() {
  const { userId } = useAuth();
  const [loaded, setLoaded] = useState<{ userId: string; rows: NotificationRow[]; extras: NotificationExtras } | null>(null);
  const rows = loaded && loaded.userId === userId ? loaded.rows : [];
  const extras = loaded && loaded.userId === userId ? loaded.extras : NO_EXTRAS;

  useEffect(() => {
    if (!userId) return;
    let live = true;
    const refresh = () =>
      void fetchLatest().then(async ({ data }) => {
        const next = (data as NotificationRow[] | null) ?? [];
        const more = await fetchExtras(next).catch(() => NO_EXTRAS);
        if (live) setLoaded({ userId, rows: next, extras: more });
      });
    refresh();
    const stop = subscribeChanges('notifications', refresh, { filter: `user_id=eq.${userId}` });
    return () => {
      live = false;
      stop();
    };
  }, [userId]);

  const markAllRead = useCallback(async () => {
    if (!userId) return;
    await supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null);
    const { data } = await fetchLatest();
    const next = (data as NotificationRow[] | null) ?? [];
    setLoaded({ userId, rows: next, extras: await fetchExtras(next).catch(() => NO_EXTRAS) });
  }, [userId]);

  return { rows, extras, unread: rows.filter((r) => !r.read_at).length, markAllRead };
}
