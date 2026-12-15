import { describe, expect, it } from 'vitest';
import { byDay, mistakesFrom } from './journal';
import { candidateLessons, poolFromLesson, splitPracticeId } from './practice';
import type { IndexedLesson, SkillDef, WeakRow } from './types';

const skills: SkillDef[] = [
  { id: 'storage', he: 'אחסון', en: 'Storage', module: 'm05' },
  { id: 'quality', he: 'איכות', en: 'Quality', module: 'm09' },
];
const L = (id: string, module: string, terms: string[], questions = 3): IndexedLesson => ({ id, module, title_he: id, minutes: 5, terms, files: [], questions, interview_q: '' });
const lessons = [L('m05-l1', 'm05', ['delta-lake']), L('m05-l2', 'm05', ['scd2']), L('m09-l1', 'm09', ['expectations']), L('m05-l3', 'm05', [], 0)];
const spot = (skill: string, term: string): WeakRow => ({ skill, term, score: 3, wrong_count: 2, hint_count: 0, lapse_count: 0, correct_days: 0, status: 'open', last_event_at: '2026-12-15T10:00:00Z' });

describe('candidateLessons', () => {
  it('puts the lessons that teach the term first, then the skill, and skips lessons without a quiz', () => {
    expect(candidateLessons([spot('storage', 'scd2')], lessons, skills)).toEqual(['m05-l2', 'm05-l1']);
  });
  it('serves the worst spot first and respects the maximum', () => {
    expect(candidateLessons([spot('quality', 'expectations'), spot('storage', 'scd2')], lessons, skills, 2)).toEqual(['m09-l1', 'm05-l2']);
  });
  it('returns nothing for a skill with no lessons', () => {
    expect(candidateLessons([spot('spark', '')], lessons, skills)).toEqual([]);
  });
});

describe('poolFromLesson', () => {
  it('ids questions as lesson:question and finds the term in the text', () => {
    const pool = poolFromLesson(lessons[1]!, [{ id: 'q1', q: 'מה שומר SCD2?', options: [{ text: 'היסטוריה' }] }, { id: 'q2', q: 'שאלה אחרת', options: [] }], skills);
    expect(pool).toEqual([
      { id: 'm05-l2:q1', skill: 'storage', term: 'scd2' },
      { id: 'm05-l2:q2', skill: 'storage', term: '' },
    ]);
    expect(splitPracticeId('m05-l2:q1')).toEqual({ lesson: 'm05-l2', question: 'q1' });
  });
  it('gives nothing when the module has no skill', () => {
    expect(poolFromLesson(L('m99-l1', 'm99', []), [{ id: 'q1', q: 'x', options: [] }], skills)).toEqual([]);
  });
});

describe('journal', () => {
  const ev = (kind: string, ref: string, payload: Record<string, unknown>, at: string) => ({ kind: kind as 'quiz_answer', ref_id: ref, payload, occurred_at: at });
  it('keeps only mistakes, newest first', () => {
    const m = mistakesFrom([
      ev('quiz_answer', 'm05-l2:q1', { correct: false, term: 'scd2' }, '2026-12-14T10:00:00Z'),
      ev('quiz_answer', 'm05-l2:q2', { correct: true }, '2026-12-14T11:00:00Z'),
      ev('problem_attempt', 'sql-003', { passed: false }, '2026-12-15T09:00:00Z'),
      ev('problem_attempt', 'sql-004', { passed: true }, '2026-12-15T09:30:00Z'),
      ev('srs_review', 't:join', { correct: false }, '2026-12-13T09:00:00Z'),
      ev('minutes', '', {}, '2026-12-15T12:00:00Z'),
    ]);
    expect(m.map((x) => x.refId)).toEqual(['sql-003', 'm05-l2:q1', 't:join']);
    expect(m[1]).toMatchObject({ kind: 'quiz', lesson: 'm05-l2', question: 'q1', term: 'scd2' });
  });
  it('groups by day and honours the limit', () => {
    const m = mistakesFrom([ev('problem_attempt', 'a', { passed: false }, '2026-12-15T09:00:00Z'), ev('problem_attempt', 'b', { passed: false }, '2026-12-15T08:00:00Z'), ev('problem_attempt', 'c', { passed: false }, '2026-12-14T08:00:00Z')], 3);
    expect(byDay(m).map((d) => [d.day, d.items.length])).toEqual([['2026-12-15', 2], ['2026-12-14', 1]]);
    expect(mistakesFrom([ev('problem_attempt', 'a', { passed: false }, '2026-12-15T09:00:00Z'), ev('problem_attempt', 'b', { passed: false }, '2026-12-15T08:00:00Z')], 1)).toHaveLength(1);
  });
});
