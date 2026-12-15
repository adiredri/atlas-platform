import { describe, expect, it, vi } from 'vitest';
import { ProgressQueue, type KeyValueStorage } from './queue';
import { backoffMs, flushQueue, type RecordEvents } from './sync';
import { fromEvents, localStreak } from './local';

const memory = (): KeyValueStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
};
const lesson = (owner: string | null, ref = 'l1') => ({ kind: 'lesson_completed' as const, ref_id: ref, payload: {}, owner });

describe('ProgressQueue', () => {
  it('persists events and reloads them', () => {
    const s = memory();
    const q = new ProgressQueue(s);
    q.add(lesson(null));
    expect(new ProgressQueue(s).size()).toBe(1);
  });

  it('survives corrupted storage and drops malformed entries', () => {
    const s = memory();
    s.setItem('atlas.progress.queue.v1', '{nope');
    expect(new ProgressQueue(s).size()).toBe(0);
    s.setItem('atlas.progress.queue.v1', JSON.stringify([{ kind: 'x' }, null, 5]));
    expect(new ProgressQueue(s).size()).toBe(0);
  });

  it('hands anonymous events to the next user and never sends one user events as another', () => {
    const q = new ProgressQueue(memory());
    q.add(lesson(null, 'anon'));
    q.add(lesson('alice', 'mine'));
    expect(q.pending('bob').map((e) => e.ref_id)).toEqual(['anon']);
    expect(q.pending('alice').map((e) => e.ref_id)).toEqual(['anon', 'mine']);
    expect(q.adopt('bob')).toBe(1);
    expect(q.pending('alice').map((e) => e.ref_id)).toEqual(['mine']);
    expect(q.pendingCount('bob')).toBe(1);
  });

  it('keeps at most `max` events, dropping the oldest', () => {
    const q = new ProgressQueue(memory(), 'k', 3);
    for (let i = 0; i < 5; i++) q.add(lesson(null, `l${i}`));
    expect(q.all().map((e) => e.ref_id)).toEqual(['l2', 'l3', 'l4']);
  });

  it('keeps working in memory when storage throws', () => {
    const broken: KeyValueStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {},
    };
    const q = new ProgressQueue(broken);
    q.add(lesson(null));
    expect(q.size()).toBe(1);
  });
});

describe('flushQueue', () => {
  const ok = (rejected: string[] = []): RecordEvents => vi.fn(async (events) => ({ data: { inserted: events.length - rejected.length, duplicates: 0, rejected }, error: null }));

  it('sends in batches of 100, oldest first, and empties the queue', async () => {
    const q = new ProgressQueue(memory(), 'k', 1000);
    for (let i = 0; i < 250; i++) q.add(lesson('u', `l${i}`));
    const record = ok();
    const out = await flushQueue(q, 'u', record);
    expect(out).toEqual({ sent: 250, rejected: 0 });
    expect(record).toHaveBeenCalledTimes(3);
    expect(q.size()).toBe(0);
  });

  it('drops rejected events too (they would never succeed)', async () => {
    const q = new ProgressQueue(memory());
    const bad = q.add(lesson('u', 'bad'));
    q.add(lesson('u', 'good'));
    const out = await flushQueue(q, 'u', ok([bad.client_event_id]));
    expect(out.rejected).toBe(1);
    expect(q.size()).toBe(0);
  });

  it('keeps everything on a network failure and reports it', async () => {
    const q = new ProgressQueue(memory());
    q.add(lesson('u'));
    const out = await flushQueue(q, 'u', async () => {
      throw new Error('offline');
    });
    expect(out.error).toBe('offline');
    expect(q.size()).toBe(1);
  });

  it('flags auth errors so the controller waits for a new session', async () => {
    const q = new ProgressQueue(memory());
    q.add(lesson('u'));
    const out = await flushQueue(q, 'u', async () => ({ data: null, error: { message: 'JWT expired', status: 401 } }));
    expect(out.needsAuth).toBe(true);
    expect(q.size()).toBe(1);
  });

  it('does not touch another user\'s events', async () => {
    const q = new ProgressQueue(memory());
    q.add(lesson('other'));
    const record = ok();
    await flushQueue(q, 'u', record);
    expect(record).not.toHaveBeenCalled();
    expect(q.size()).toBe(1);
  });
});

describe('backoffMs', () => {
  it('doubles up to five minutes', () => {
    expect([1, 2, 3].map(backoffMs)).toEqual([2000, 4000, 8000]);
    expect(backoffMs(20)).toBe(300_000);
  });
});

describe('local progress', () => {
  const at = (day: string) => `${day}T10:00:00.000Z`;
  it('counts lessons once, minutes capped, and attempts', () => {
    const p = fromEvents([
      { client_event_id: '1', kind: 'lesson_completed', ref_id: 'a', payload: {}, occurred_at: at('2026-12-14'), owner: null },
      { client_event_id: '2', kind: 'lesson_completed', ref_id: 'a', payload: {}, occurred_at: at('2026-12-15'), owner: null },
      { client_event_id: '3', kind: 'minutes', ref_id: null, payload: { minutes: 999 }, occurred_at: at('2026-12-15'), owner: null },
      { client_event_id: '4', kind: 'problem_attempt', ref_id: 'p', payload: { passed: false }, occurred_at: at('2026-12-15'), owner: null },
      { client_event_id: '5', kind: 'problem_attempt', ref_id: 'p', payload: { passed: true }, occurred_at: at('2026-12-15'), owner: null },
    ]);
    expect(Object.keys(p.lessons)).toEqual(['a']);
    expect(p.minutes).toBe(240);
    expect(p.problems.p).toEqual({ passed: true, attempts: 2 });
  });

  it('computes a streak that survives "not yet today"', () => {
    expect(localStreak(['2026-12-13', '2026-12-14'], '2026-12-15')).toBe(2);
    expect(localStreak(['2026-12-13', '2026-12-15'], '2026-12-15')).toBe(1);
    expect(localStreak([], '2026-12-15')).toBe(0);
  });
});
