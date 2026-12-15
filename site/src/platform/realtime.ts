import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from './client';

export type ChangeEvent = 'INSERT' | 'UPDATE' | 'DELETE' | '*';

/**
 * Subscribes to row changes of one table (RLS applies: you only receive rows you may read).
 * Tables published to realtime: messages, notifications, challenge_entries, friendships, thread_members.
 * Returns an unsubscribe function; call it from an effect cleanup.
 */
export function subscribeChanges<T extends Record<string, unknown>>(
  table: string,
  onChange: (payload: { event: Exclude<ChangeEvent, '*'>; row: T; old: Partial<T> }) => void,
  opts: { event?: ChangeEvent; filter?: string; channel?: string } = {},
): () => void {
  const name = opts.channel ?? `atlas:${table}:${opts.filter ?? 'all'}:${Math.random().toString(36).slice(2, 8)}`;
  const channel: RealtimeChannel = supabase
    .channel(name)
    .on(
      'postgres_changes' as never,
      { event: opts.event ?? '*', schema: 'public', table, ...(opts.filter ? { filter: opts.filter } : {}) } as never,
      ((p: { eventType: Exclude<ChangeEvent, '*'>; new: T; old: Partial<T> }) => onChange({ event: p.eventType, row: p.new, old: p.old })) as never,
    )
    .subscribe();
  return () => {
    void supabase.removeChannel(channel);
  };
}
