import { createClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config';

/**
 * The one Supabase client of the site. Sessions live in localStorage under `atlas.auth` and refresh themselves.
 * Sign-in goes through the `login` Edge Function (see api.ts), which hands the session to `setSession`.
 */
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'atlas.auth' },
  realtime: { params: { eventsPerSecond: 10 } },
});
