import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config';
import type { SessionTokens } from './types';

/** An error from an Edge Function, with a stable `code` for logic and a Hebrew message for people. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public messageHe: string,
    public retryAfter?: number,
  ) {
    super(code);
  }
}

const NETWORK_HE = 'אין חיבור לשרת. בדוק את האינטרנט ונסה שוב.';
const GENERIC_HE = 'משהו השתבש. נסה שוב.';

export interface CallOptions {
  /** bearer token for the admin functions */
  token?: string;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

export async function callFunction<T>(name: string, body: unknown, opts: CallOptions = {}): Promise<T> {
  const doFetch = opts.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(`${SUPABASE_URL}/functions/v1/${name}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_ANON_KEY,
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      },
      body: JSON.stringify(body),
      signal: opts.signal,
    });
  } catch {
    throw new ApiError(0, 'network', NETWORK_HE);
  }
  const data = (await res.json().catch(() => null)) as { error?: { code?: string; message_he?: string; retry_after?: number } } | null;
  if (!res.ok) {
    const e = data?.error;
    throw new ApiError(res.status, e?.code ?? 'server_error', e?.message_he ?? GENERIC_HE, e?.retry_after);
  }
  return data as T;
}

export interface AuthResult {
  session: (SessionTokens & { expires_at?: number }) | null;
}
export interface SignupResult extends AuthResult {
  recovery_code: string;
  user: { id: string; username: string };
}

export const signupRequest = (b: { username: string; password: string; invite_code: string; display_name?: string }) =>
  callFunction<SignupResult>('signup', b);
export const loginRequest = (b: { username: string; password: string }) => callFunction<AuthResult>('login', b);
export const recoverRequest = (b: { username: string; recovery_code: string; new_password: string }) =>
  callFunction<{ recovery_code: string }>('recover', b);
