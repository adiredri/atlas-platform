import { describe, expect, it } from 'vitest';
import { lessonForTerm, resolveCard, termIdsOf, type ReviewContext } from './review';
import type { BankQuestion, IndexedLesson, SkillDef } from './types';

const lesson: IndexedLesson = { id: 'm05-l1', module: 'm05', title_he: 'אחסון', minutes: 10, terms: ['delta-lake', 'scd2'], files: [], questions: 3, interview_q: 'מה זה SCD2?' };
const ctx: ReviewContext = {
  lessons: new Map([[lesson.id, lesson]]),
  skills: [{ id: 'storage', he: 'אחסון', en: 'Storage', module: 'm05' } as SkillDef],
  bank: new Map([['iq-sql-01', { id: 'iq-sql-01', round: 'sql', level: 2, q: 'שאלה', model_answer: 'תשובה', rubric: ['א'], skills: ['sql'], terms: ['join'] } as BankQuestion]]),
  terms: new Map([['scd2', { id: 'scd2', he: 'SCD2', en: 'Slowly Changing Dimension 2', short: 'שומר היסטוריה' }]]),
};

describe('resolveCard', () => {
  it('shows a term with its skill from the lesson that teaches it', () => {
    const c = resolveCard('t:scd2', ctx)!;
    expect(c.kind).toBe('term');
    expect(c.skill).toBe('storage');
    expect(c.term).toBe('scd2');
    expect(c.back).toBe('שומר היסטוריה');
  });
  it('shows a lesson question with the lesson skill', () => {
    const c = resolveCard('lq:m05-l1', ctx)!;
    expect(c.front).toBe('מה זה SCD2?');
    expect(c.skill).toBe('storage');
    expect(c.link?.to).toBe('/lesson/m05-l1');
  });
  it('shows a bank question with its rubric and first skill', () => {
    const c = resolveCard('iq-sql-01', ctx)!;
    expect(c.rubric).toEqual(['א']);
    expect(c.skill).toBe('sql');
    expect(c.term).toBe('join');
  });
  it('returns null for content that is gone and for unknown ids', () => {
    expect(resolveCard('t:missing', ctx)).toBeNull();
    expect(resolveCard('lq:nope', ctx)).toBeNull();
    expect(resolveCard('iq-sql-99', ctx)).toBeNull();
    expect(resolveCard('weird', ctx)).toBeNull();
  });
  it('finds the lesson for a term and lists term ids', () => {
    expect(lessonForTerm('delta-lake', ctx.lessons.values())?.id).toBe('m05-l1');
    expect(lessonForTerm('x', ctx.lessons.values())).toBeUndefined();
    expect(termIdsOf(['t:a', 'lq:b', 't:c'])).toEqual(['a', 'c']);
  });
});
