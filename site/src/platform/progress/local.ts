import type { QueuedEvent } from './queue';

/**
 * A small summary computed from events on this device, so anonymous visitors still see their own progress.
 * Once signed in, the server's derived tables (progress_summary, lesson_state, ...) are the source of truth.
 */
export interface LocalProgress {
  lessons: Record<string, string>;
  problems: Record<string, { passed: boolean; attempts: number }>;
  minutes: number;
  days: string[];
}

export const emptyLocal = (): LocalProgress => ({ lessons: {}, problems: {}, minutes: 0, days: [] });

export function applyLocal(state: LocalProgress, e: Pick<QueuedEvent, 'kind' | 'ref_id' | 'payload' | 'occurred_at'>): LocalProgress {
  const day = e.occurred_at.slice(0, 10);
  const days = state.days.includes(day) ? state.days : [...state.days, day].slice(-400);
  switch (e.kind) {
    case 'lesson_completed':
      if (!e.ref_id) return state;
      return { ...state, days, lessons: { ...state.lessons, [e.ref_id]: state.lessons[e.ref_id] ?? e.occurred_at } };
    case 'problem_attempt': {
      if (!e.ref_id) return state;
      const prev = state.problems[e.ref_id] ?? { passed: false, attempts: 0 };
      return {
        ...state,
        days,
        problems: { ...state.problems, [e.ref_id]: { passed: prev.passed || e.payload.passed === true, attempts: prev.attempts + 1 } },
      };
    }
    case 'minutes': {
      const m = typeof e.payload.minutes === 'number' ? Math.min(Math.max(Math.trunc(e.payload.minutes), 0), 240) : 0;
      return { ...state, days, minutes: state.minutes + m };
    }
    default:
      return { ...state, days };
  }
}

export function fromEvents(events: readonly QueuedEvent[]): LocalProgress {
  return events.reduce<LocalProgress>((s, e) => applyLocal(s, e), emptyLocal());
}

export function localStreak(days: readonly string[], today: string): number {
  const set = new Set(days);
  let streak = 0;
  const d = new Date(`${today}T00:00:00Z`);
  if (!set.has(today)) d.setUTCDate(d.getUTCDate() - 1);
  while (set.has(d.toISOString().slice(0, 10))) {
    streak++;
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return streak;
}
