import type { QueuedEvent } from '@/platform/progress/queue';
import { levelFromXp } from './readiness';
import type { LessonResult } from './readability';

export interface Derived {
  skillXp: Record<string, number>;
  lessons: Record<string, LessonResult>;
  problemsPassed: number;
  minutes: number;
  days: string[];
}

/**
 * The same derivation the server runs (backend migration 2), over the events on this device. It is what an anonymous
 * visitor sees. Once signed in, the server's tables are the source of truth and this is not used.
 * Skill XP: correct quiz +1, passed problem +2 (first pass), correct SRS +1, skill listed in a completed lesson +3 (first completion).
 */
export function deriveFromEvents(events: readonly Pick<QueuedEvent, 'kind' | 'ref_id' | 'payload' | 'occurred_at'>[]): Derived {
  const out: Derived = { skillXp: {}, lessons: {}, problemsPassed: 0, minutes: 0, days: [] };
  const passedProblems = new Set<string>();
  const add = (skill: unknown, xp: number) => {
    if (typeof skill === 'string' && /^[a-z0-9][a-z0-9_.:-]{0,47}$/.test(skill)) out.skillXp[skill] = (out.skillXp[skill] ?? 0) + xp;
  };
  for (const e of events) {
    const p = e.payload ?? {};
    const day = e.occurred_at.slice(0, 10);
    if (!out.days.includes(day)) out.days.push(day);
    switch (e.kind) {
      case 'lesson_completed': {
        if (!e.ref_id) break;
        const first = !out.lessons[e.ref_id]?.completed;
        out.lessons[e.ref_id] = { correct: 0, total: 0, ...out.lessons[e.ref_id], completed: true };
        if (first && Array.isArray(p.skills)) for (const s of p.skills.slice(0, 10)) add(s, 3);
        break;
      }
      case 'quiz_answer': {
        const lesson = typeof p.lesson === 'string' ? p.lesson : null;
        const ok = p.correct === true;
        if (lesson) {
          const cur = out.lessons[lesson] ?? { completed: false, correct: 0, total: 0 };
          out.lessons[lesson] = { ...cur, correct: cur.correct + (ok ? 1 : 0), total: cur.total + 1 };
        }
        if (ok) add(p.skill, 1);
        break;
      }
      case 'problem_attempt':
        if (p.passed === true && e.ref_id && !passedProblems.has(e.ref_id)) {
          passedProblems.add(e.ref_id);
          add(p.skill, 2);
        }
        break;
      case 'srs_review':
        if (p.correct === true) add(p.skill, 1);
        break;
      case 'minutes':
        out.minutes += typeof p.minutes === 'number' ? Math.min(Math.max(Math.trunc(p.minutes), 0), 240) : 0;
        break;
      default:
        break;
    }
  }
  out.problemsPassed = passedProblems.size;
  return out;
}

export const levelsFromXp = (xp: Record<string, number>): Record<string, number> =>
  Object.fromEntries(Object.entries(xp).map(([k, v]) => [k, levelFromXp(v)]));
