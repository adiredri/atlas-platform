import type { ChallengeRow, EntryRow } from '../types';

/** Seconds of countdown after both players pressed "ready". */
export const COUNTDOWN_MS = 5000;
/** Default race limit by difficulty, in seconds. */
export const RACE_LIMIT_S = { easy: 600, medium: 900, hard: 1500 } as const;

export const entryOf = (entries: readonly EntryRow[], userId: string): EntryRow | undefined => entries.find((e) => e.user_id === userId);
const ms = (iso: string | null): number | null => (iso ? Date.parse(iso) : null);

export type RacePhase =
  | 'invited' // the friend has not answered yet
  | 'declined'
  | 'getting-ready' // both accepted, waiting for both to press "ready"
  | 'countdown'
  | 'running'
  | 'over';

export interface RaceClock {
  phase: RacePhase;
  /** server time the race starts (after the countdown), when both are ready */
  startMs: number | null;
  /** server time the race ends by the clock, when the challenge has a limit */
  endMs: number | null;
  /** milliseconds until the start (countdown) or until the end (running); 0 otherwise */
  leftMs: number;
}

/**
 * Where a live race stands. Both timestamps come from the server (the trigger stamps `started_at` when a player presses
 * "ready"), and `nowMs` is the server's time (the client's clock plus the offset it measured with `server_now()`), so both
 * screens agree on the same countdown.
 */
export function raceClock(ch: Pick<ChallengeRow, 'time_limit_s'> & { kind?: string }, entries: readonly EntryRow[], nowMs: number): RaceClock {
  const idle = (phase: RacePhase): RaceClock => ({ phase, startMs: null, endMs: null, leftMs: 0 });
  if (entries.some((e) => e.status === 'declined')) return idle('declined');
  if (entries.length < 2 || entries.some((e) => e.status === 'invited')) return idle('invited');
  const readyAt = entries.map((e) => ms(e.started_at));
  if (readyAt.some((t) => t === null)) {
    return entries.every((e) => e.status === 'finished') ? idle('over') : idle('getting-ready');
  }
  const startMs = Math.max(...(readyAt as number[])) + COUNTDOWN_MS;
  const endMs = ch.time_limit_s ? startMs + ch.time_limit_s * 1000 : null;
  if (entries.every((e) => e.status === 'finished')) return { phase: 'over', startMs, endMs, leftMs: 0 };
  if (nowMs < startMs) return { phase: 'countdown', startMs, endMs, leftMs: startMs - nowMs };
  if (endMs !== null && nowMs >= endMs) return { phase: 'over', startMs, endMs, leftMs: 0 };
  return { phase: 'running', startMs, endMs, leftMs: endMs === null ? 0 : endMs - nowMs };
}

export type OutcomeReason = 'pending' | 'first' | 'faster' | 'fewer_attempts' | 'only_one' | 'nobody' | 'tie' | 'declined';
export interface Outcome {
  decided: boolean;
  /** user id of the winner; null for a tie, no winner or when undecided */
  winner: string | null;
  reason: OutcomeReason;
}

/** How long an entry took: the stored solve time, or for a race the finish minus the shared start. */
function took(e: EntryRow, startMs: number | null): number | null {
  if (e.solve_ms !== null) return e.solve_ms;
  const f = ms(e.finished_at);
  return f !== null && startMs !== null ? Math.max(0, f - startMs) : null;
}

/**
 * Who won. A race goes to whoever passed first by the server's finish time. A "send" challenge goes to the one who solved it,
 * then the faster solve, then fewer attempts. When a race clock ran out, an unfinished player counts as not passed.
 */
export function outcome(ch: Pick<ChallengeRow, 'kind' | 'time_limit_s'>, entries: readonly EntryRow[], nowMs: number): Outcome {
  if (entries.some((e) => e.status === 'declined')) return { decided: true, winner: null, reason: 'declined' };
  if (entries.length < 2) return { decided: false, winner: null, reason: 'pending' };
  const clock = ch.kind === 'race' ? raceClock(ch, entries, nowMs) : null;
  const expired = clock?.phase === 'over';
  const done = entries.every((e) => e.status === 'finished') || expired;
  if (!done) return { decided: false, winner: null, reason: 'pending' };
  const passed = entries.filter((e) => e.status === 'finished' && e.passed);
  if (passed.length === 0) return { decided: true, winner: null, reason: 'nobody' };
  if (passed.length === 1) return { decided: true, winner: passed[0]!.user_id, reason: 'only_one' };
  const [a, b] = passed as [EntryRow, EntryRow];
  if (ch.kind === 'race') {
    const fa = ms(a.finished_at) ?? Infinity;
    const fb = ms(b.finished_at) ?? Infinity;
    if (fa === fb) return { decided: true, winner: null, reason: 'tie' };
    return { decided: true, winner: fa < fb ? a.user_id : b.user_id, reason: 'first' };
  }
  const ta = took(a, clock?.startMs ?? null);
  const tb = took(b, clock?.startMs ?? null);
  if (ta !== null && tb !== null && ta !== tb) return { decided: true, winner: ta < tb ? a.user_id : b.user_id, reason: 'faster' };
  if (a.attempts !== b.attempts) return { decided: true, winner: a.attempts < b.attempts ? a.user_id : b.user_id, reason: 'fewer_attempts' };
  return { decided: true, winner: null, reason: 'tie' };
}

export const OUTCOME_HE: Record<OutcomeReason, string> = {
  pending: 'עוד לא נגמר',
  first: 'עבר ראשון את כל הבדיקות',
  faster: 'פתר מהר יותר',
  fewer_attempts: 'פתר בפחות ניסיונות',
  only_one: 'רק הוא פתר',
  nobody: 'אף אחד לא פתר',
  tie: 'תיקו',
  declined: 'האתגר נדחה',
};

/** mm:ss for a countdown or a solve time. */
export function clock(msTotal: number): string {
  const s = Math.max(0, Math.round(msTotal / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** The offset to add to Date.now() to get server time, from one round trip: the server's answer arrived midway. */
export function serverOffset(serverIso: string, sentAt: number, receivedAt: number): number {
  return Date.parse(serverIso) - (sentAt + receivedAt) / 2;
}
