import type { QueuedEvent } from '@/platform/progress/queue';

/** One wrong answer or failed attempt from the progress log. */
export interface Mistake {
  kind: 'quiz' | 'problem' | 'srs';
  refId: string;
  at: string;
  /** lesson id for a quiz mistake ("m05-l3:q2" -> "m05-l3"), problem id for a problem */
  lesson?: string;
  question?: string;
  term?: string;
}

type Row = Pick<QueuedEvent, 'kind' | 'ref_id' | 'payload' | 'occurred_at'>;

/** Mistakes newest first, from the events of the log (server rows or this device's queue). Repeats of one item are kept: they are the signal. */
export function mistakesFrom(events: readonly Row[], limit = 100): Mistake[] {
  const out: Mistake[] = [];
  for (const e of events) {
    const p = e.payload ?? {};
    if (!e.ref_id) continue;
    if (e.kind === 'quiz_answer' && p.correct === false) {
      const i = e.ref_id.lastIndexOf(':');
      out.push({ kind: 'quiz', refId: e.ref_id, at: e.occurred_at, ...(i > 0 ? { lesson: e.ref_id.slice(0, i), question: e.ref_id.slice(i + 1) } : {}), ...(typeof p.term === 'string' && p.term ? { term: p.term } : {}) });
    } else if (e.kind === 'problem_attempt' && p.passed === false) {
      out.push({ kind: 'problem', refId: e.ref_id, at: e.occurred_at });
    } else if (e.kind === 'srs_review' && p.correct === false) {
      out.push({ kind: 'srs', refId: e.ref_id, at: e.occurred_at, ...(typeof p.term === 'string' && p.term ? { term: p.term } : {}) });
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}

/** Groups mistakes by day (local date of the ISO string, YYYY-MM-DD) for the journal list. */
export function byDay(items: readonly Mistake[]): Array<{ day: string; items: Mistake[] }> {
  const map = new Map<string, Mistake[]>();
  for (const m of items) {
    const day = m.at.slice(0, 10);
    map.set(day, [...(map.get(day) ?? []), m]);
  }
  return [...map.entries()].map(([day, list]) => ({ day, items: list }));
}
