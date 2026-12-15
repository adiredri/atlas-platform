import { useEffect, useState } from 'react';
import { supabase } from '@/platform/client';
import { useAuth } from '@/platform/auth/store';

const cache = new Map<string, boolean>();

/** True when the signed-in person is the site admin (the `admins` table is readable only for your own row). */
export function useIsAdmin(): boolean {
  const { userId } = useAuth();
  const [, force] = useState(0);
  useEffect(() => {
    if (!userId || cache.has(userId)) return;
    let live = true;
    void supabase
      .from('admins')
      .select('user_id')
      .maybeSingle()
      .then(({ data }) => {
        cache.set(userId, !!data);
        if (live) force((n) => n + 1);
      });
    return () => {
      live = false;
    };
  }, [userId]);
  return !!userId && cache.get(userId) === true;
}
