import { useSyncExternalStore } from 'react';
import { emitProgress } from './events';

/**
 * The arena's own record of what the learner did, kept in localStorage. It drives the "solved" filter,
 * the counters and the "continue" suggestions. The shared, account-wide progress is fed through
 * `emitProgress` (events.ts) in parallel.
 */

export interface ProblemRecord {
  attempts: number;
  passed: boolean;
  /** the learner saw the solution before the first pass */
  assisted: boolean;
  hints: number;
  bestMs?: number;
  passedAt?: string;
  interview?: { passed: boolean; ms: number; at: string };
}

export type ProgressMap = Record<string, ProblemRecord>;

const KEY = 'atlas.arena.v1';
const listeners = new Set<() => void>();
let cache: ProgressMap | null = null;

function read(): ProgressMap {
  if (cache) return cache;
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : {};
    cache = parsed && typeof parsed === 'object' ? (parsed as ProgressMap) : {};
  } catch {
    cache = {};
  }
  return cache;
}

function write(next: ProgressMap): void {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode or quota: the in-memory copy still works for this visit */
  }
  listeners.forEach((l) => l());
}

const blank = (): ProblemRecord => ({ attempts: 0, passed: false, assisted: false, hints: 0 });

function update(id: string, fn: (r: ProblemRecord) => ProblemRecord): void {
  const all = read();
  write({ ...all, [id]: fn(all[id] ?? blank()) });
}

export interface ProblemMeta {
  difficulty: 'easy' | 'medium' | 'hard';
  topic?: string;
}

export function recordHint(id: string, meta: ProblemMeta, hintNumber: number): void {
  let first = false;
  update(id, (r) => {
    if (hintNumber > r.hints) first = true;
    return { ...r, hints: Math.max(r.hints, hintNumber) };
  });
  if (first) emitProgress({ kind: 'hint_opened', ref_id: id, payload: { context: 'problem', skill: 'sql', ...(meta.topic ? { term: meta.topic } : {}) } });
}

export function recordAttempt(id: string, meta: ProblemMeta, passed: boolean, ms: number, assisted: boolean): void {
  update(id, (r) => {
    const firstPass = passed && !r.passed;
    return {
      ...r,
      attempts: r.attempts + 1,
      passed: r.passed || passed,
      assisted: firstPass ? assisted : r.assisted,
      ...(passed ? { bestMs: r.bestMs === undefined ? ms : Math.min(r.bestMs, ms) } : {}),
      ...(firstPass ? { passedAt: new Date().toISOString() } : {}),
    };
  });
  emitProgress({
    kind: 'problem_attempt',
    ref_id: id,
    payload: { passed, ms: Math.max(0, Math.round(ms)), difficulty: meta.difficulty, lang: 'sql', skill: 'sql', ...(meta.topic ? { term: meta.topic } : {}) },
  });
}

export function recordInterview(id: string, passed: boolean, ms: number): void {
  update(id, (r) => ({ ...r, interview: { passed, ms, at: new Date().toISOString() } }));
}

export function getRecord(id: string): ProblemRecord | undefined {
  return read()[id];
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useProgress(): ProgressMap {
  return useSyncExternalStore(subscribe, read, () => ({}));
}

/** Test helper. */
export function resetProgressForTests(): void {
  cache = null;
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

const CODE_KEY = 'atlas.arena.code.v1';

/** The learner's unsent code per problem, so a refresh or a trip to another page loses nothing. */
export function loadDraft(id: string): string | null {
  try {
    const all = JSON.parse(localStorage.getItem(CODE_KEY) ?? '{}') as Record<string, string>;
    return typeof all[id] === 'string' ? all[id]! : null;
  } catch {
    return null;
  }
}

export function saveDraft(id: string, code: string, starter: string): void {
  try {
    const all = JSON.parse(localStorage.getItem(CODE_KEY) ?? '{}') as Record<string, string>;
    if (code === starter) delete all[id];
    else all[id] = code.slice(0, 20_000);
    localStorage.setItem(CODE_KEY, JSON.stringify(all));
    // the progress feature copies the draft to the account (features/progress/lib/resume.ts)
    window.dispatchEvent(new CustomEvent('atlas:draft', { detail: { id } }));
  } catch {
    /* ignore */
  }
}
