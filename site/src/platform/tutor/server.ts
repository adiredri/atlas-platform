import { buildMessages, buildSystemPrompt, parseRequest } from './prompt';
import type { TutorErrorCode, TutorEvent } from './types';

/**
 * Request handling for `site/api/tutor.ts`. Framework-free: takes a Web `Request`, returns a Web
 * `Response`, and receives everything it needs (env, fetch, clock, limiter) as arguments so it can
 * be tested without Vercel.
 *
 * Order of checks: feature flag (API key present) -> sign-in -> rate limit -> body -> model call.
 * The tutor costs money per question, so every step before the model call is cheap and strict.
 */

export interface TutorEnv {
  ANTHROPIC_API_KEY?: string | undefined;
  /** Default `claude-sonnet-5-5`. */
  TUTOR_MODEL?: string | undefined;
  /** Questions per user per UTC day. Default 30. */
  TUTOR_DAILY_LIMIT?: string | undefined;
  SUPABASE_URL?: string | undefined;
  SUPABASE_ANON_KEY?: string | undefined;
  /** Vite-style names also work, so one set of variables serves the client and the function. */
  VITE_SUPABASE_URL?: string | undefined;
  VITE_SUPABASE_ANON_KEY?: string | undefined;
}

export interface RateLimiter {
  /** Count one question for `userId`. Resolve `false` when the user is over a limit. */
  take(userId: string, now: number): Promise<boolean>;
}

/**
 * Per-instance limiter: a daily quota plus a short burst guard. Serverless instances do not share
 * memory, so this is a soft limit; the hard cap on spend is the monthly limit set in the Anthropic
 * console (see the guide for Adir). A durable limiter can implement the same interface on Supabase.
 */
export function memoryRateLimiter(dailyLimit: number, burst = { max: 5, windowMs: 60_000 }): RateLimiter {
  const days = new Map<string, { day: string; n: number }>();
  const recent = new Map<string, number[]>();
  return {
    async take(userId, now) {
      const day = new Date(now).toISOString().slice(0, 10);
      const d = days.get(userId);
      const count = d && d.day === day ? d.n : 0;
      if (count >= dailyLimit) return false;
      const stamps = (recent.get(userId) ?? []).filter((t) => now - t < burst.windowMs);
      if (stamps.length >= burst.max) return false;
      stamps.push(now);
      recent.set(userId, stamps);
      days.set(userId, { day, n: count + 1 });
      return true;
    },
  };
}

export interface TutorDeps {
  env: TutorEnv;
  fetchImpl?: typeof fetch;
  now?: () => number;
  limiter: RateLimiter;
}

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } as const;

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function supabaseConfig(env: TutorEnv): { url: string; key: string } | null {
  const url = env.SUPABASE_URL ?? env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_ANON_KEY ?? env.VITE_SUPABASE_ANON_KEY;
  return url && key ? { url: url.replace(/\/$/, ''), key } : null;
}

/** Ask Supabase Auth who the bearer token belongs to. Works for any signing algorithm. */
export async function verifyUser(
  request: Request,
  env: TutorEnv,
  fetchImpl: typeof fetch,
): Promise<{ id: string } | 'unauthorized' | 'misconfigured'> {
  const cfg = supabaseConfig(env);
  if (!cfg) return 'misconfigured';
  const auth = request.headers.get('authorization') ?? '';
  const token = /^Bearer\s+(\S+)$/i.exec(auth)?.[1];
  if (!token) return 'unauthorized';
  try {
    const res = await fetchImpl(`${cfg.url}/auth/v1/user`, { headers: { authorization: `Bearer ${token}`, apikey: cfg.key } });
    if (!res.ok) return 'unauthorized';
    const user = (await res.json()) as { id?: unknown };
    return typeof user.id === 'string' && user.id ? { id: user.id } : 'unauthorized';
  } catch {
    return 'unauthorized';
  }
}

const sse = (e: TutorEvent): string => `data: ${JSON.stringify(e)}\n\n`;

/** Re-emit the model's stream as our small event protocol (text deltas only). */
function relayStream(upstream: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  let buffer = '';
  let finished = false;
  const reader = upstream.getReader();

  const handle = (line: string, controller: ReadableStreamDefaultController<Uint8Array>): void => {
    if (!line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload) return;
    let evt: { type?: string; delta?: { type?: string; text?: string } };
    try {
      evt = JSON.parse(payload);
    } catch {
      return;
    }
    if (evt.type === 'content_block_delta' && evt.delta?.type === 'text_delta' && evt.delta.text) {
      controller.enqueue(enc.encode(sse({ t: 'delta', text: evt.delta.text })));
    } else if (evt.type === 'message_stop') {
      finished = true;
      controller.enqueue(enc.encode(sse({ t: 'done' })));
    } else if (evt.type === 'error') {
      finished = true;
      controller.enqueue(enc.encode(sse({ t: 'error', code: 'upstream' })));
    }
  };

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          if (!finished) controller.enqueue(enc.encode(sse({ t: 'error', code: 'upstream' })));
          controller.close();
          return;
        }
        buffer += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf('\n')) >= 0) {
          handle(buffer.slice(0, nl).replace(/\r$/, ''), controller);
          buffer = buffer.slice(nl + 1);
        }
      } catch {
        controller.enqueue(enc.encode(sse({ t: 'error', code: 'upstream' })));
        controller.close();
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
}

/** GET: is the tutor switched on? 200 when the key is present, 503 when it is not. */
export function handleStatus(env: TutorEnv): Response {
  return env.ANTHROPIC_API_KEY
    ? json(200, { enabled: true })
    : json(503, { enabled: false, error: 'unavailable' satisfies TutorErrorCode });
}

export async function handleAsk(request: Request, deps: TutorDeps): Promise<Response> {
  const { env } = deps;
  const doFetch = deps.fetchImpl ?? fetch;
  const now = (deps.now ?? Date.now)();

  if (!env.ANTHROPIC_API_KEY) return json(503, { error: 'unavailable' satisfies TutorErrorCode });

  const user = await verifyUser(request, env, doFetch);
  if (user === 'misconfigured') return json(503, { error: 'unavailable' satisfies TutorErrorCode });
  if (user === 'unauthorized') return json(401, { error: 'unauthorized' satisfies TutorErrorCode });

  let body: unknown;
  try {
    if (Number(request.headers.get('content-length') ?? 0) > 64_000) return json(413, { error: 'bad_request' });
    body = await request.json();
  } catch {
    return json(400, { error: 'bad_request' satisfies TutorErrorCode });
  }
  const parsed = parseRequest(body);
  if (!parsed) return json(400, { error: 'bad_request' satisfies TutorErrorCode });

  if (!(await deps.limiter.take(user.id, now))) return json(429, { error: 'rate_limited' satisfies TutorErrorCode });

  let upstream: Response;
  try {
    upstream = await doFetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: env.TUTOR_MODEL || 'claude-sonnet-5-5',
        max_tokens: 900,
        stream: true,
        system: buildSystemPrompt(parsed.mode, parsed.hintLevel, parsed.allowSolution === true),
        messages: buildMessages(parsed),
      }),
    });
  } catch {
    return json(502, { error: 'upstream' satisfies TutorErrorCode });
  }
  if (upstream.status === 429) return json(429, { error: 'rate_limited' satisfies TutorErrorCode });
  if (!upstream.ok || !upstream.body) return json(502, { error: 'upstream' satisfies TutorErrorCode });

  return new Response(relayStream(upstream.body), {
    status: 200,
    headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' },
  });
}

export function dailyLimitFrom(env: TutorEnv): number {
  const n = Number(env.TUTOR_DAILY_LIMIT);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 30;
}
