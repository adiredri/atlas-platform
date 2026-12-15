import type { IndexedLesson } from './types';

export interface LessonResult {
  completed: boolean;
  correct: number;
  total: number;
}

/** A file counts as "read" when a lesson that links it is completed and its quiz is answered mostly right (60%). */
export const PASS_RATIO = 0.6;

export function lessonPassed(r: LessonResult | undefined, hasQuiz: boolean): boolean {
  if (!r?.completed) return false;
  if (!hasQuiz || r.total === 0) return true;
  return r.correct / r.total >= PASS_RATIO;
}

export interface Readability {
  /** 0..100 */
  percent: number;
  filesTotal: number;
  filesDone: number;
  /** files that no passed lesson covers yet, for the "what is left" hint */
  open: string[];
}

/** Project readability (spec #progress): the share of the repo files the lessons link, that the learner has read and passed. */
export function projectReadability(lessons: readonly IndexedLesson[], results: Record<string, LessonResult>): Readability {
  const all = new Set<string>();
  const done = new Set<string>();
  for (const l of lessons) {
    const ok = lessonPassed(results[l.id], l.questions > 0);
    for (const f of l.files) {
      all.add(f);
      if (ok) done.add(f);
    }
  }
  const open = [...all].filter((f) => !done.has(f)).sort();
  return { percent: all.size === 0 ? 0 : Math.round((done.size / all.size) * 100), filesTotal: all.size, filesDone: done.size, open };
}

/** Lessons of each module that are passed, to find finished modules. */
export function modulesDone(lessons: readonly IndexedLesson[], results: Record<string, LessonResult>): string[] {
  const byModule = new Map<string, IndexedLesson[]>();
  for (const l of lessons) byModule.set(l.module, [...(byModule.get(l.module) ?? []), l]);
  return [...byModule.entries()].filter(([, ls]) => ls.every((l) => results[l.id]?.completed)).map(([m]) => m);
}
