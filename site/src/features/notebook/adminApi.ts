import { callFunction } from '@/platform/api';
import { supabase } from '@/platform/client';
import type { GapStatus, InboxItem } from './model';

async function token(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? '';
}

type Decision = Exclude<GapStatus, 'draft'>;

/** The admin inbox through the gap-admin Edge Function (admin only; the server checks the flag). */
export const gapAdmin = {
  list: async () => (await callFunction<{ items: InboxItem[] }>('gap-admin', { action: 'list' }, { token: await token() })).items,
  setStatus: async (id: string, status: Decision, note?: string, ref?: string) =>
    (await callFunction<{ changed: number }>('gap-admin', { action: 'set_status', id, status, note, ref }, { token: await token() })).changed,
  merge: async (ids: string[], target: string) =>
    (await callFunction<{ changed: number }>('gap-admin', { action: 'merge', ids, target }, { token: await token() })).changed,
  unmerge: async (ids: string[]) =>
    (await callFunction<{ changed: number }>('gap-admin', { action: 'unmerge', ids }, { token: await token() })).changed,
};
