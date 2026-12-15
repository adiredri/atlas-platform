import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/platform/client';
import { subscribeChanges } from '@/platform/realtime';
import { useAuth } from '@/platform/auth/store';
import type { NotificationRow } from '@/platform/types';

const fetchLatest = () =>
  supabase.from('notifications').select('id, kind, actor_id, ref, read_at, created_at').order('created_at', { ascending: false }).limit(20);

/** The latest 20 notifications of the signed-in user, kept fresh by realtime. */
export function useNotifications() {
  const { userId } = useAuth();
  const [loaded, setLoaded] = useState<{ userId: string; rows: NotificationRow[] } | null>(null);
  const rows = loaded && loaded.userId === userId ? loaded.rows : [];

  useEffect(() => {
    if (!userId) return;
    let live = true;
    const refresh = () =>
      void fetchLatest().then(({ data }) => {
        if (live) setLoaded({ userId, rows: (data as NotificationRow[] | null) ?? [] });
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
    setLoaded({ userId, rows: (data as NotificationRow[] | null) ?? [] });
  }, [userId]);

  return { rows, unread: rows.filter((r) => !r.read_at).length, markAllRead };
}
