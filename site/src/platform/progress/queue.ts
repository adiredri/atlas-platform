import type { ProgressKind } from '../types';

/** One progress event waiting to be sent. `owner` is the user who produced it, or null while nobody was signed in. */
export interface QueuedEvent {
  client_event_id: string;
  kind: ProgressKind;
  ref_id: string | null;
  payload: Record<string, unknown>;
  occurred_at: string;
  owner: string | null;
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const QUEUE_KEY = 'atlas.progress.queue.v1';
export const MAX_QUEUED = 3000;

const KINDS: ReadonlySet<string> = new Set(['lesson_completed', 'quiz_answer', 'hint_opened', 'problem_attempt', 'srs_review', 'minutes']);

function isQueuedEvent(x: unknown): x is QueuedEvent {
  if (!x || typeof x !== 'object') return false;
  const e = x as Record<string, unknown>;
  return (
    typeof e.client_event_id === 'string' &&
    typeof e.kind === 'string' &&
    KINDS.has(e.kind) &&
    (e.ref_id === null || typeof e.ref_id === 'string') &&
    typeof e.payload === 'object' &&
    e.payload !== null &&
    typeof e.occurred_at === 'string' &&
    (e.owner === null || typeof e.owner === 'string')
  );
}

/**
 * The offline queue: an append-only list in localStorage. Anonymous visitors record progress with `owner = null`;
 * whoever signs in next on this browser takes those events over (that is the "merge on signup"). Events recorded while
 * signed in belong to that user and are never sent under someone else's account.
 * The server deduplicates by `client_event_id`, so sending an event twice is harmless.
 */
export class ProgressQueue {
  private events: QueuedEvent[];

  constructor(
    private storage: KeyValueStorage,
    private key = QUEUE_KEY,
    private max = MAX_QUEUED,
  ) {
    this.events = this.read();
  }

  private read(): QueuedEvent[] {
    try {
      const raw = this.storage.getItem(this.key);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter(isQueuedEvent) : [];
    } catch {
      return [];
    }
  }

  private write(): void {
    try {
      this.storage.setItem(this.key, JSON.stringify(this.events));
    } catch {
      // storage full or blocked (private mode): keep working in memory, the session still syncs while the tab lives
    }
  }

  size(): number {
    return this.events.length;
  }

  all(): readonly QueuedEvent[] {
    return this.events;
  }

  add(e: Omit<QueuedEvent, 'client_event_id' | 'occurred_at'> & Partial<Pick<QueuedEvent, 'client_event_id' | 'occurred_at'>>): QueuedEvent {
    const full: QueuedEvent = {
      ...e,
      client_event_id: e.client_event_id ?? crypto.randomUUID(),
      occurred_at: e.occurred_at ?? new Date().toISOString(),
    };
    this.events.push(full);
    if (this.events.length > this.max) this.events.splice(0, this.events.length - this.max);
    this.write();
    return full;
  }

  /** Events that may be sent as `userId`: anonymous ones and the user's own, oldest first. */
  pending(userId: string, limit = 100): QueuedEvent[] {
    const out: QueuedEvent[] = [];
    for (const e of this.events) {
      if (e.owner === null || e.owner === userId) out.push(e);
      if (out.length >= limit) break;
    }
    return out;
  }

  pendingCount(userId: string | null): number {
    return this.events.filter((e) => e.owner === null || e.owner === userId).length;
  }

  /** Marks the anonymous events as belonging to `userId` (called right after sign-in or signup). */
  adopt(userId: string): number {
    let n = 0;
    for (const e of this.events) {
      if (e.owner === null) {
        e.owner = userId;
        n++;
      }
    }
    if (n) this.write();
    return n;
  }

  ack(ids: Iterable<string>): void {
    const gone = new Set(ids);
    if (!gone.size) return;
    this.events = this.events.filter((e) => !gone.has(e.client_event_id));
    this.write();
  }

  clear(): void {
    this.events = [];
    this.storage.removeItem(this.key);
  }
}
