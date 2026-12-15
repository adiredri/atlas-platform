import { supabase } from '../client';
import { backoffMs, flushQueue, type RecordEvents } from './sync';
import { notifyProgress, queue, subscribeProgress } from './store';

const record: RecordEvents = async (events) => {
  const payload = events.map(({ client_event_id, kind, ref_id, payload, occurred_at }) => ({ client_event_id, kind, ref_id, payload, occurred_at }));
  const { data, error } = await supabase.rpc('record_events', { p_events: payload });
  return { data: (data as never) ?? null, error: error ? { message: error.message, code: error.code } : null };
};

/**
 * Keeps the local queue and the server in step: flushes right after sign-in, shortly after new events (debounced),
 * when the tab becomes visible or the network returns, and every minute. Failures back off up to five minutes.
 * Returns a function that stops everything.
 */
export function startProgressSync(getUserId: () => string | null): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let failures = 0;
  let stopped = false;

  const schedule = (ms: number) => {
    if (stopped) return;
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), ms);
  };

  async function flush() {
    const userId = getUserId();
    if (running || !userId || !queue.pendingCount(userId)) return;
    running = true;
    try {
      queue.adopt(userId);
      const out = await flushQueue(queue, userId, record);
      notifyProgress();
      if (out.error) {
        failures++;
        // an expired session cannot be fixed by retrying fast: wait for the token refresh or a new sign-in
        schedule(out.needsAuth ? 60_000 : backoffMs(failures));
      } else {
        failures = 0;
      }
    } finally {
      running = false;
    }
  }

  const unsub = subscribeProgress(() => schedule(3_000));
  const onOnline = () => schedule(500);
  const onVisible = () => document.visibilityState === 'visible' && schedule(500);
  window.addEventListener('online', onOnline);
  document.addEventListener('visibilitychange', onVisible);
  const interval = setInterval(() => void flush(), 60_000);
  schedule(500);

  return () => {
    stopped = true;
    clearTimeout(timer);
    clearInterval(interval);
    unsub();
    window.removeEventListener('online', onOnline);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

/** Flush now (used right after sign-in so the first screen already shows merged progress). */
export async function flushNow(userId: string) {
  queue.adopt(userId);
  const out = await flushQueue(queue, userId, record);
  notifyProgress();
  return out;
}
