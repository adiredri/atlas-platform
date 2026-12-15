import { findTerm, slug } from './bridge';
import { skillOfModule } from './readiness';
import type { PracticeItem } from './weak';
import type { IndexedLesson, SkillDef, WeakRow } from './types';

/** How many lessons the practice set may read (each is one fetch of about 100 KB). */
export const MAX_PRACTICE_LESSONS = 6;

/**
 * Lessons whose quiz can serve the weak spots: first those that teach the spot's term, then the others of the spot's skill
 * (the module's skill, roles.yaml). Spots are taken in order, so the worst spot gets its lessons first. At most six lessons.
 */
export function candidateLessons(spots: readonly WeakRow[], lessons: readonly IndexedLesson[], skills: SkillDef[], max = MAX_PRACTICE_LESSONS): string[] {
  const out: string[] = [];
  const add = (id: string) => {
    if (!out.includes(id) && out.length < max) out.push(id);
  };
  for (const s of spots) {
    const withQuiz = lessons.filter((l) => l.questions > 0);
    for (const l of withQuiz) if (s.term && l.terms.includes(s.term)) add(l.id);
    for (const l of withQuiz) if (skillOfModule(skills, l.module) === s.skill) add(l.id);
  }
  return out;
}

export interface QuizLike {
  id: string;
  q: string;
  options: Array<{ text: string }>;
}

/** Practice items of one lesson's quiz, with the skill of its module and the term that the question text mentions. */
export function poolFromLesson(lesson: IndexedLesson, quiz: readonly QuizLike[], skills: SkillDef[], names: Record<string, string> = {}): PracticeItem[] {
  const skill = slug(skillOfModule(skills, lesson.module));
  if (!skill) return [];
  return quiz.map((q) => ({
    id: `${lesson.id}:${q.id}`,
    skill,
    term: findTerm([q.q, ...q.options.map((o) => o.text)].join(' '), lesson.terms, names),
  }));
}

/** Splits a practice item id back into lesson and question. */
export function splitPracticeId(id: string): { lesson: string; question: string } {
  const i = id.lastIndexOf(':');
  return { lesson: id.slice(0, i), question: id.slice(i + 1) };
}
