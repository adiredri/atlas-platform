import type { TutorErrorCode, TutorEvent, TutorRequest } from './types';

/**
 * Browser side of the tutor. Streams the answer from `/api/tutor`, and turns every failure into a
 * short Hebrew message instead of an exception the UI has to understand.
 */

export const TUTOR_ERRORS_HE: Record<TutorErrorCode, string> = {
  unavailable: 'המורה כבוי כרגע.',
  unauthorized: 'צריך להתחבר כדי לשאול את המורה.',
  rate_limited: 'שאלת הרבה היום. נסו שוב מאוחר יותר או מחר.',
  bad_request: 'לא הצלחתי להבין את הבקשה. נסו לנסח אותה מחדש.',
  upstream: 'המורה לא הצליח לענות הפעם. נסו שוב בעוד רגע.',
  network: 'אין חיבור לשרת. בדקו את האינטרנט ונסו שוב.',
  cancelled: 'העצרתם את התשובה.',
};

export class TutorError extends Error {
  constructor(
    public readonly code: TutorErrorCode,
    /** Whatever text arrived before the failure; safe to keep on screen. */
    public readonly partial = '',
  ) {
    super(TUTOR_ERRORS_HE[code]);
    this.name = 'TutorError';
  }
  get message_he(): string {
    return TUTOR_ERRORS_HE[this.code];
  }
}

export interface TutorClientOptions {
  /** Default `/api/tutor`. */
  endpoint?: string;
  /** Returns the current Supabase access token, or null when signed out. */
  getToken: () => Promise<string | null>;
  fetchImpl?: typeof fetch;
}

export interface AskOptions {
  /** Called with the WHOLE answer so far, each time it grows. */
  onText?: (text: string) => void;
  signal?: AbortSignal;
}

/** True when the function is deployed and switched on. Any failure counts as "off": the UI hides the tutor. */
export async function tutorEnabled(options: Pick<TutorClientOptions, 'endpoint' | 'fetchImpl'> = {}): Promise<boolean> {
  const doFetch = options.fetchImpl ?? fetch;
  try {
    const res = await doFetch(options.endpoint ?? '/api/tutor', { method: 'GET' });
    if (!res.ok) return false;
    const body = (await res.json()) as { enabled?: unknown };
    return body.enabled === true;
  } catch {
    return false;
  }
}

const STATUS_TO_CODE: Record<number, TutorErrorCode> = {
  400: 'bad_request',
  401: 'unauthorized',
  413: 'bad_request',
  429: 'rate_limited',
  503: 'unavailable',
};

export async function askTutor(
  request: TutorRequest,
  client: TutorClientOptions,
  options: AskOptions = {},
): Promise<string> {
  const doFetch = client.fetchImpl ?? fetch;
  const token = await client.getToken();
  if (!token) throw new TutorError('unauthorized');

  let res: Response;
  try {
    res = await doFetch(client.endpoint ?? '/api/tutor', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(request),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (e) {
    throw new TutorError(options.signal?.aborted || (e as { name?: string }).name === 'AbortError' ? 'cancelled' : 'network');
  }
  if (!res.ok || !res.body) throw new TutorError(STATUS_TO_CODE[res.status] ?? 'upstream');

  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buffer = '';
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += dec.decode(value, { stream: true });
      let sep: number;
      while ((sep = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);
        const line = block.split('\n').find((l) => l.startsWith('data:'));
        if (!line) continue;
        let evt: TutorEvent;
        try {
          evt = JSON.parse(line.slice(5)) as TutorEvent;
        } catch {
          continue;
        }
        if (evt.t === 'delta') {
          text += evt.text;
          options.onText?.(text);
        } else if (evt.t === 'error') {
          throw new TutorError(evt.code, text);
        } else if (evt.t === 'done') {
          return text;
        }
      }
    }
  } catch (e) {
    if (e instanceof TutorError) throw e;
    throw new TutorError(options.signal?.aborted ? 'cancelled' : 'network', text);
  }
  // The stream ended without a `done` event: keep what we have, but say it was cut.
  throw new TutorError('upstream', text);
}
