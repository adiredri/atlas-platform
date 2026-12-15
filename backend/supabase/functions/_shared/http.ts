import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
};

/** Hebrew messages shown to the user; `code` is stable for the client. */
const MESSAGES: Record<string, string> = {
  invalid_json: 'הבקשה אינה תקינה.',
  invalid_request: 'הבקשה אינה תקינה.',
  invalid_username: 'שם משתמש: 3 עד 20 תווים, אותיות קטנות באנגלית, ספרות וקו תחתון.',
  reserved_username: 'שם המשתמש הזה שמור. בחר אחר.',
  username_taken: 'שם המשתמש כבר תפוס.',
  invalid_password: 'סיסמה: לפחות 8 תווים (ועד 72 בייטים).',
  weak_password: 'הסיסמה לא יכולה להיות זהה לשם המשתמש.',
  invalid_invite: 'קוד ההזמנה אינו תקף.',
  invalid_credentials: 'שם משתמש או סיסמה שגויים.',
  invalid_recovery: 'שם משתמש או קוד שחזור שגויים.',
  locked: 'יותר מדי ניסיונות. נסה שוב מאוחר יותר.',
  rate_limited: 'יותר מדי בקשות. נסה שוב מאוחר יותר.',
  unauthorized: 'נדרשת התחברות.',
  forbidden: 'אין הרשאה.',
  not_found: 'המשתמש לא נמצא.',
  method_not_allowed: 'שיטה לא נתמכת.',
  server_error: 'שגיאה בשרת. נסה שוב.',
};

export class HttpError extends Error {
  constructor(public status: number, public code: string, public extra: Record<string, unknown> = {}) {
    super(code);
  }
}

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/** Wraps a POST-only JSON handler: CORS, body parsing, uniform errors. Unexpected errors are logged, never echoed. */
export function serve(handler: (body: Record<string, unknown>, req: Request) => Promise<Response>) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    try {
      if (req.method !== 'POST') throw new HttpError(405, 'method_not_allowed');
      let body: Record<string, unknown>;
      try {
        const parsed = await req.json();
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
        body = parsed as Record<string, unknown>;
      } catch {
        throw new HttpError(400, 'invalid_json');
      }
      return await handler(body, req);
    } catch (e) {
      if (e instanceof HttpError) {
        return json(e.status, { error: { code: e.code, message_he: MESSAGES[e.code] ?? MESSAGES.server_error, ...e.extra } });
      }
      console.error('unhandled', e instanceof Error ? e.message : e);
      return json(500, { error: { code: 'server_error', message_he: MESSAGES.server_error } });
    }
  });
}

export function clientIp(req: Request): string {
  const h = req.headers;
  const raw = h.get('cf-connecting-ip') ?? h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0] ?? 'unknown';
  return raw.trim().slice(0, 64).replace(/[^0-9a-fA-F:.]/g, '') || 'unknown';
}

function env(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`missing env ${name}`);
  return v;
}

export const adminClient = (): SupabaseClient =>
  createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });

export const anonClient = (): SupabaseClient =>
  createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });

/** Calls a service-role-only SQL function (see migration 20261215000100). */
export async function rpc<T = unknown>(admin: SupabaseClient, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await admin.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data as T;
}

export const sessionPayload = (s: { access_token: string; refresh_token: string; expires_in?: number; expires_at?: number; token_type?: string }) => ({
  access_token: s.access_token,
  refresh_token: s.refresh_token,
  expires_in: s.expires_in,
  expires_at: s.expires_at,
  token_type: s.token_type ?? 'bearer',
});

/** Rate limiting helpers over svc_rate_*: `guard` throws 429 when locked; `fail` counts a failed attempt. */
export async function guard(admin: SupabaseClient, buckets: string[]): Promise<void> {
  for (const b of buckets) {
    const wait = await rpc<number>(admin, 'svc_rate_peek', { p_bucket: b });
    if (wait > 0) throw new HttpError(429, 'locked', { retry_after: wait });
  }
}
export async function hit(admin: SupabaseClient, bucket: string, max: number, windowS: number, lockS: number): Promise<number> {
  return await rpc<number>(admin, 'svc_rate_hit', { p_bucket: bucket, p_max: max, p_window_s: windowS, p_lock_s: lockS });
}
export async function clear(admin: SupabaseClient, bucket: string): Promise<void> {
  await rpc(admin, 'svc_rate_clear', { p_bucket: bucket });
}

/** Authenticates the caller of an admin function and checks the admin flag. Returns the user id. */
export async function requireAdmin(admin: SupabaseClient, req: Request): Promise<string> {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) throw new HttpError(401, 'unauthorized');
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'unauthorized');
  const isAdmin = await rpc<boolean>(admin, 'svc_is_admin', { p_user: data.user.id });
  if (!isAdmin) throw new HttpError(403, 'forbidden');
  return data.user.id;
}
