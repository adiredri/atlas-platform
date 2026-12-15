import type { Term } from '@/features/lesson/types';
import { slug } from './bridge';
import { skillOfModule } from './readiness';
import { cardKind } from './srs';
import type { BankQuestion, IndexedLesson, SkillDef } from './types';

/** What one spaced-repetition card shows. The card ids are the conventions in srs.ts. */
export interface ReviewCard {
  id: string;
  kind: 'term' | 'lesson-question' | 'bank-question';
  /** the prompt */
  front: string;
  /** secondary line under the prompt (the English name of a term) */
  sub?: string;
  /** the answer, plain text */
  back: string;
  /** what to tick in a self-check (bank questions only) */
  rubric?: string[];
  /** where to read more */
  link?: { to: string; label: string };
  /** sent with the review so the skill meter and the weak spots move */
  skill?: string;
  term?: string;
}

export interface ReviewContext {
  lessons: ReadonlyMap<string, IndexedLesson>;
  skills: SkillDef[];
  bank: ReadonlyMap<string, BankQuestion>;
  terms: ReadonlyMap<string, Term>;
}

/** The first lesson that teaches a term, to find the term's skill and a place to read. */
export function lessonForTerm(termId: string, lessons: Iterable<IndexedLesson>): IndexedLesson | undefined {
  for (const l of lessons) if (l.terms.includes(termId)) return l;
  return undefined;
}

/** Turns a card id into something showable, or null when the content it points to is gone (the card is then skipped). */
export function resolveCard(id: string, ctx: ReviewContext): ReviewCard | null {
  switch (cardKind(id)) {
    case 'term': {
      const termId = id.slice(2);
      const t = ctx.terms.get(termId);
      if (!t) return null;
      const lesson = lessonForTerm(termId, ctx.lessons.values());
      const skill = lesson ? slug(skillOfModule(ctx.skills, lesson.module)) : undefined;
      return {
        id,
        kind: 'term',
        front: `מה זה ${t.he}?`,
        sub: t.en,
        back: t.short,
        link: { to: `/library/${t.id}`, label: 'להסבר המלא במילון' },
        ...(skill ? { skill } : {}),
        term: slug(termId),
      };
    }
    case 'lesson-question': {
      const lessonId = id.slice(3);
      const l = ctx.lessons.get(lessonId);
      if (!l || !l.interview_q) return null;
      const skill = slug(skillOfModule(ctx.skills, l.module));
      return {
        id,
        kind: 'lesson-question',
        front: l.interview_q,
        sub: l.title_he,
        back: 'ענו בקול או בכתב, ואז פתחו את השיעור ובדקו מול התשובה המלאה והמחוון שבסופו.',
        link: { to: `/lesson/${l.id}`, label: 'לשיעור' },
        ...(skill ? { skill } : {}),
        ...(l.terms[0] ? { term: slug(l.terms[0]) } : {}),
      };
    }
    case 'bank-question': {
      const q = ctx.bank.get(id);
      if (!q) return null;
      return {
        id,
        kind: 'bank-question',
        front: q.q,
        back: q.model_answer,
        rubric: q.rubric,
        link: { to: `/interview/q/${q.id}`, label: 'לתרגול המלא' },
        ...(slug(q.skills[0]) ? { skill: slug(q.skills[0]) } : {}),
        ...(q.terms?.[0] ? { term: slug(q.terms[0]) } : {}),
      };
    }
    default:
      return null;
  }
}

/** Ids of the glossary terms behind the term cards in a list, to fetch their text. */
export const termIdsOf = (cardIds: readonly string[]): string[] => cardIds.filter((c) => cardKind(c) === 'term').map((c) => c.slice(2));
