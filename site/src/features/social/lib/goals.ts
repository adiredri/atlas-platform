import type { GoalRow } from '../types';

export interface LessonLite {
  id: string;
  module: string;
}
export interface Done {
  done: number;
  total: number;
}
export interface GoalProgress {
  mine: Done | null;
  /** null when the partner's privacy hides it, or the goal has nothing to measure */
  theirs: Done | null;
  /** 0..100, the lower of the two sides (a shared goal is reached together) */
  percent: number | null;
}

const pct = (d: Done) => (d.total === 0 ? 0 : Math.round((d.done / d.total) * 100));

/**
 * How far two people are on a shared goal. A module goal counts the module's lessons each has completed; a lesson or problem goal
 * is one item. A custom goal has no number: the two of them mark it done by hand.
 */
export function goalProgress(
  goal: Pick<GoalRow, 'target_kind' | 'target_ref'>,
  lessons: readonly LessonLite[],
  mine: { completed: ReadonlySet<string>; solved: ReadonlySet<string> },
  theirs: { completed: ReadonlySet<string>; solved: ReadonlySet<string> } | null,
): GoalProgress {
  const ref = goal.target_ref;
  const measure = (s: { completed: ReadonlySet<string>; solved: ReadonlySet<string> }): Done | null => {
    if (!ref) return null;
    if (goal.target_kind === 'module') {
      const ids = lessons.filter((l) => l.module === ref).map((l) => l.id);
      return { done: ids.filter((id) => s.completed.has(id)).length, total: ids.length };
    }
    if (goal.target_kind === 'lesson') return { done: s.completed.has(ref) ? 1 : 0, total: 1 };
    if (goal.target_kind === 'problem') return { done: s.solved.has(ref) ? 1 : 0, total: 1 };
    return null;
  };
  const m = measure(mine);
  const t = theirs ? measure(theirs) : null;
  const percent = m === null ? null : t === null ? pct(m) : Math.min(pct(m), pct(t));
  return { mine: m, theirs: t, percent };
}

/** "יום חמישי, 18 בדצמבר" or null. */
export function dueLabel(due: string | null): string | null {
  if (!due) return null;
  const d = new Date(`${due}T12:00:00`);
  return Number.isNaN(d.getTime()) ? null : new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
}
