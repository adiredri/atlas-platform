import type { ProgressQueue, QueuedEvent } from './queue';

export interface RecordResult {
  inserted: number;
  duplicates: number;
  rejected: string[];
}

/** The one call the sync needs; in the app it is `supabase.rpc('record_events', ...)`. */
export type RecordEvents = (events: QueuedEvent[]) => Promise<{ data: RecordResult | null; error: { message: string; code?: string; status?: number } | null }>;

export interface FlushOutcome {
  sent: number;
  rejected: number;
  /** set when the flush stopped early; the events stay queued and will be retried */
  error?: string;
  /** true when retrying later cannot help until the user signs in again */
  needsAuth?: boolean;
}

const BATCH = 100;

function isAuthError(e: { message: string; code?: string; status?: number }): boolean {
  return e.status === 401 || e.status === 403 || e.code === '28000' || /jwt|not_authenticated/i.test(e.message);
}

/**
 * Sends everything the user may send, in batches, oldest first. Acknowledged events leave the queue: inserted ones,
 * replays the server already had, and rejected ones (invalid events are dropped, they would never succeed).
 * A failed batch stops the flush and keeps its events for the next attempt, so order is never broken.
 */
export async function flushQueue(queue: ProgressQueue, userId: string, record: RecordEvents): Promise<FlushOutcome> {
  let sent = 0;
  let rejected = 0;
  for (;;) {
    const batch = queue.pending(userId, BATCH);
    if (!batch.length) return { sent, rejected };
    let res;
    try {
      res = await record(batch);
    } catch (e) {
      return { sent, rejected, error: e instanceof Error ? e.message : 'network' };
    }
    if (res.error || !res.data) {
      const err = res.error ?? { message: 'empty response' };
      return { sent, rejected, error: err.message, needsAuth: isAuthError(err) };
    }
    queue.ack(batch.map((b) => b.client_event_id));
    sent += res.data.inserted + res.data.duplicates;
    rejected += res.data.rejected.length;
    if (batch.length < BATCH) return { sent, rejected };
  }
}

/** Exponential backoff with a cap, in milliseconds: 2s, 4s, 8s ... 5 min. */
export function backoffMs(failures: number): number {
  return Math.min(2000 * 2 ** Math.max(0, failures - 1), 5 * 60_000);
}
