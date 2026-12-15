import type { IndexedLesson, RoleDef, SkillDef } from '@/features/progress/lib/types';
import { projectReadability } from '@/features/progress/lib/readability';
import { roleReadiness } from '@/features/progress/lib/readiness';
import { effectiveStreak, lastWeeks } from '@/features/progress/lib/summary';
import type { PersonData } from '../api';
import type { PersonView, AttemptInfo } from './compare';

const attemptMap = (rows: PersonData['attempts']): Map<string, AttemptInfo> =>
  new Map(rows.map((a) => [a.problem_id, { attempts: a.attempts_count, passed: a.passed, bestMs: a.best_ms, lastAt: a.last_attempt_at }]));

/**
 * Turns what the server returned for one person into the numbers of the compare screen. `tier` is how much that person lets the
 * viewer see: with `summary` the lesson, attempt and weak-spot tables are hidden by the database, so those parts stay `null`
 * instead of showing a misleading zero.
 */
export function buildView(input: {
  id: string;
  name: string;
  isMe: boolean;
  data: PersonData;
  tier: 'all' | 'summary';
  lessons: readonly IndexedLesson[];
  skills: readonly SkillDef[];
  role: RoleDef | null;
  now: Date;
}): PersonView {
  const { data, tier, now } = input;
  const xp = Object.fromEntries(data.skills.map((s) => [s.skill, s.xp]));
  const levels = Object.fromEntries(data.skills.map((s) => [s.skill, s.level]));
  const full = tier === 'all';
  const results = Object.fromEntries(data.states.map((s) => [s.lesson_id, { completed: s.status === 'completed', correct: s.quiz_correct, total: s.quiz_total }]));
  return {
    id: input.id,
    name: input.name,
    isMe: input.isMe,
    lessons: data.summary?.lessons_completed ?? 0,
    problems: data.summary?.problems_solved ?? 0,
    minutes: data.summary?.minutes_total ?? 0,
    points: data.summary?.points_total ?? 0,
    streak: effectiveStreak(data.summary?.streak_current ?? 0, data.summary?.last_active_date ?? null, now),
    weeks: lastWeeks(data.weekly, now, 8),
    xp,
    levels,
    readability: full ? projectReadability(input.lessons, results).percent : null,
    readiness: input.role ? roleReadiness(input.role, [...input.skills], levels).percent : null,
    attempts: full ? attemptMap(data.attempts) : null,
    weak: full ? data.weak : null,
  };
}
