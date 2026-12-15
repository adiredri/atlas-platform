// Both values are public by design: they ship in the bundle and only open what RLS allows (see backend/SCHEMA.md).
// Vercel project env vars override them per environment; the defaults point at the hosted `data-atlas` project
// so a fresh clone or a preview deployment works without configuration.
const env = import.meta.env as Record<string, string | undefined>;

export const SUPABASE_URL: string = env.VITE_SUPABASE_URL || 'https://osbugkcgmjrcieovfcvw.supabase.co';
export const SUPABASE_ANON_KEY: string = env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_mwlZ_NHogdXfszx3bcX_7g_uyd__JwH';
