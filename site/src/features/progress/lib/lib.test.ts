import { describe, expect, it } from 'vitest';
import { evaluateAchievements } from './achievements';
import { findTerm, mapLessonEvent, slug } from './bridge';
import { deriveFromEvents } from './derive';
import { lessonPassed, modulesDone, projectReadability } from './readability';
import { levelFromXp, levelProgress, missingToTarget, roleReadiness, skillOfModule, skillWeight } from './readiness';
import { mergeLessonState, packState, sameState } from './resume';
import { boxCounts, cardKind, dueCards, nextBox } from './srs';
import type { IndexedLesson, RoleDef, SkillDef } from './types';
import { buildPracticeSet, topWeakSpots, weakReasonHe } from './weak';

const skills: SkillDef[] = [
  { id: 'modeling', he: 'מידול', en: 'Modeling', module: 'm05' },
  { id: 'spark', he: 'Spark', en: 'Spark', module: 'm04' },
  { id: 'sql', he: 'SQL', en: 'SQL', module: null },
  { id: 'finance', he: 'כספים', en: 'Finance', module: 'm21' },
];
const role: RoleDef = { id: 'engineer', he: 'x', en: 'x', summary: 'x', modules: { m05: 3, m04: 2, m21: 0 }, extra: { sql: 3 } };

describe('readiness', () => {
  it('maps xp to levels like the server', () => {
    expect([0, 4, 5, 19, 20, 49, 50, 99, 100].map(levelFromXp)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4]);
    expect(levelProgress(0)).toBe(0);
    expect(levelProgress(12.5)).toBeCloseTo((12.5 - 5) / 15);
    expect(levelProgress(500)).toBe(1);
  });
  it('takes the weight from the module, or from extra for module-less skills', () => {
    expect(skillWeight(role, skills[0]!)).toBe(3);
    expect(skillWeight(role, skills[2]!)).toBe(3);
    expect(skillWeight(role, skills[3]!)).toBe(0);
  });
  it('is 0 with no progress, 100 at the required levels, and ignores skills the role does not need', () => {
    expect(roleReadiness(role, skills, {}).percent).toBe(0);
    const full = roleReadiness(role, skills, { modeling: 3, spark: 2, sql: 4 });
    expect(full.percent).toBe(100);
    expect(full.items.map((i) => i.skill.id)).toEqual(['modeling', 'spark', 'sql']);
  });
  it('weights by importance: a core skill moves the score more than an important one', () => {
    const a = roleReadiness(role, skills, { modeling: 3 }).percent; // weight 3 of 8
    const b = roleReadiness(role, skills, { spark: 2 }).percent; // weight 2 of 8
    expect(a).toBe(38);
    expect(b).toBe(25);
  });
  it('lists the biggest gaps first until the target is reached', () => {
    const r = roleReadiness(role, skills, { spark: 2 }); // 25%
    const m = missingToTarget(role, r, 80);
    expect(m.steps.map((s) => s.skill.id)).toEqual(['modeling', 'sql']); // 3 + 3 of 8
    expect(m.reachable).toBe(true);
    expect(m.percentAfter).toBeGreaterThanOrEqual(80);
    expect(m.steps[0]).toMatchObject({ from: 0, to: 3, gain: 38 });
  });
  it('needs no steps when already over the target', () => {
    const r = roleReadiness(role, skills, { modeling: 3, spark: 2, sql: 3 });
    expect(missingToTarget(role, r).steps).toEqual([]);
  });
  it('finds the skill of a module', () => {
    expect(skillOfModule(skills, 'm05')).toBe('modeling');
    expect(skillOfModule(skills, 'm99')).toBeNull();
    // a skill can collect lessons from further modules through `modules`
    expect(skillOfModule([...skills, { id: 'sql', he: 'x', en: 'SQL', module: null, modules: ['m30', 'm31'] }], 'm31')).toBe('sql');
  });
});

describe('spaced repetition', () => {
  it('moves up on a right answer, back to box 1 on a wrong one, and a new card starts in box 1', () => {
    expect(nextBox(1, true)).toBe(2);
    expect(nextBox(5, true)).toBe(5);
    expect(nextBox(4, false)).toBe(1);
    expect(nextBox(null, true)).toBe(1);
  });
  it('lists due cards oldest first and counts boxes', () => {
    const now = new Date('2026-12-15T10:00:00Z');
    const cards = [
      { card_id: 'b', box: 2, due_at: '2026-12-15T09:00:00Z' },
      { card_id: 'a', box: 1, due_at: '2026-12-14T09:00:00Z' },
      { card_id: 'c', box: 3, due_at: '2026-12-16T09:00:00Z' },
    ];
    expect(dueCards(cards, now).map((c) => c.card_id)).toEqual(['a', 'b']);
    expect(dueCards(cards, now, 1)).toHaveLength(1);
    expect(boxCounts(cards)).toEqual([1, 1, 1, 0, 0]);
  });
  it('knows the card kinds', () => {
    expect([cardKind('t:scd2'), cardKind('lq:m05-l3'), cardKind('iq-sql-01'), cardKind('zzz')]).toEqual(['term', 'lesson-question', 'bank-question', 'other']);
  });
});

describe('weak spots', () => {
  const spot = (skill: string, term: string, score: number, extra = {}) => ({
    skill, term, score, wrong_count: 1, hint_count: 0, lapse_count: 0, correct_days: 0, status: 'open' as const, last_event_at: '2026-12-15T10:00:00Z', ...extra,
  });
  it('takes the top five open spots by score', () => {
    const rows = [spot('a', '', 1), spot('b', '', 9), spot('c', '', 5, { status: 'closed' }), spot('d', '', 4), spot('e', '', 3), spot('f', '', 2), spot('g', '', 8)];
    expect(topWeakSpots(rows).map((r) => r.skill)).toEqual(['b', 'g', 'd', 'e', 'f']);
  });
  it('explains in Hebrew', () => {
    expect(weakReasonHe({ wrong_count: 3, hint_count: 1, lapse_count: 0, correct_days: 0 })).toBe('3 טעויות, רמז אחד');
    expect(weakReasonHe({ wrong_count: 1, hint_count: 0, lapse_count: 2, correct_days: 2 })).toBe('טעות אחת, 2 חזרות שנכשלו. 2 מתוך 3 תשובות נכונות בימים שונים');
  });
  it('builds a practice set of at most ten, term matches first, no repeats', () => {
    const rows = [spot('sql', 'null', 5), spot('modeling', '', 3)];
    const pool = [
      ...Array.from({ length: 8 }, (_, i) => ({ id: `s${i}`, skill: 'sql', term: i === 5 ? 'null' : '' })),
      ...Array.from({ length: 8 }, (_, i) => ({ id: `m${i}`, skill: 'modeling', term: '' })),
      { id: 'x', skill: 'spark', term: '' },
    ];
    const set = buildPracticeSet(rows, pool, 10);
    expect(set).toHaveLength(10);
    expect(new Set(set.map((s) => s.id)).size).toBe(10);
    expect(set[0]).toEqual({ id: 's5', skill: 'sql', term: 'null' });
    expect(set.find((s) => s.id === 'm0')!.term).toBe(''); // a skill-level spot carries no term
    expect(set.some((s) => s.id === 'x')).toBe(false);
    expect(buildPracticeSet([], pool)).toEqual([]);
  });
});

const lessons: IndexedLesson[] = [
  { id: 'm05-l1', module: 'm05', title_he: 'א', minutes: 10, terms: ['dimension', 'scd2'], files: ['a.py', 'b.py'], questions: 3, interview_q: 'q?' },
  { id: 'm05-l2', module: 'm05', title_he: 'ב', minutes: 10, terms: [], files: ['b.py', 'c.py'], questions: 3, interview_q: '' },
  { id: 'm06-l1', module: 'm06', title_he: 'ג', minutes: 10, terms: [], files: [], questions: 0, interview_q: '' },
];

describe('project readability', () => {
  it('counts a file once a passed lesson links it', () => {
    expect(lessonPassed({ completed: true, correct: 2, total: 3 }, true)).toBe(true);
    expect(lessonPassed({ completed: true, correct: 1, total: 3 }, true)).toBe(false);
    expect(lessonPassed({ completed: true, correct: 0, total: 0 }, true)).toBe(true);
    expect(lessonPassed({ completed: false, correct: 3, total: 3 }, true)).toBe(false);
    const r = projectReadability(lessons, { 'm05-l1': { completed: true, correct: 3, total: 3 } });
    expect(r).toMatchObject({ filesTotal: 3, filesDone: 2, percent: 67, open: ['c.py'] });
  });
  it('is 0 with no files, and finds finished modules', () => {
    expect(projectReadability([], {}).percent).toBe(0);
    expect(modulesDone(lessons, { 'm05-l1': { completed: true, correct: 0, total: 0 }, 'm05-l2': { completed: true, correct: 0, total: 0 } })).toEqual(['m05']);
  });
});

describe('derive from local events', () => {
  const ev = (kind: string, ref_id: string | null, payload: Record<string, unknown>, day = '2026-12-14') => ({ kind: kind as never, ref_id, payload, occurred_at: `${day}T10:00:00Z` });
  it('mirrors the server XP rules', () => {
    const d = deriveFromEvents([
      ev('quiz_answer', 'm05-l1:q1', { lesson: 'm05-l1', correct: true, skill: 'modeling' }),
      ev('quiz_answer', 'm05-l1:q2', { lesson: 'm05-l1', correct: false, skill: 'modeling' }),
      ev('lesson_completed', 'm05-l1', { skills: ['modeling'] }),
      ev('lesson_completed', 'm05-l1', { skills: ['modeling'] }, '2026-12-15'), // the second completion earns nothing
      ev('problem_attempt', 'sql-001', { passed: true, skill: 'sql' }),
      ev('problem_attempt', 'sql-001', { passed: true, skill: 'sql' }),
      ev('srs_review', 't:scd2', { correct: true, skill: 'modeling' }),
      ev('minutes', null, { minutes: 5 }),
    ]);
    expect(d.skillXp).toEqual({ modeling: 1 + 3 + 1, sql: 2 });
    expect(d.lessons['m05-l1']).toEqual({ completed: true, correct: 1, total: 2 });
    expect(d.problemsPassed).toBe(1);
    expect(d.minutes).toBe(5);
    expect(d.days).toEqual(['2026-12-14', '2026-12-15']);
  });
  it('ignores a skill that is not a slug', () => {
    expect(deriveFromEvents([ev('quiz_answer', 'x', { correct: true, skill: 'Bad Skill!' })]).skillXp).toEqual({});
  });
});

describe('achievements', () => {
  it('marks done and clamps progress', () => {
    const s = evaluateAchievements({ lessons: 12, problems: 3, minutes: 100, streakBest: 7, modulesDone: 0, box5Cards: 0, reviews: 0, weakClosed: 0, maxSkillLevel: 1, roleReady: false, mockDone: 0 });
    const by = Object.fromEntries(s.map((a) => [a.def.id, a]));
    expect(by['first-lesson']!.done).toBe(true);
    expect(by['ten-lessons']).toMatchObject({ done: true, value: 10, goal: 10 });
    expect(by['streak-7']!.done).toBe(true);
    expect(by['streak-30']).toMatchObject({ done: false, value: 7 });
    expect(by['problems-10']).toMatchObject({ done: false, value: 3 });
  });
});

describe('lesson bridge', () => {
  const ctx = (done: string[] = []) => ({ skills, lessons: new Map(lessons.map((l) => [l.id, l])), isCompleted: (id: string) => done.includes(id), termFor: () => 'scd2' });
  const d = (type: string, lesson: string, data?: Record<string, unknown>) => ({ type: type as never, lesson, at: '2026-12-15T10:00:00Z', data });
  it('maps a quiz answer with skill and term, and a unique question ref', () => {
    expect(mapLessonEvent(d('quiz_answer', 'm05-l1', { question: 'q2', option: 1, correct: false }), ctx())).toEqual([
      { kind: 'quiz_answer', refId: 'm05-l1:q2', payload: { lesson: 'm05-l1', skill: 'modeling', correct: false, term: 'scd2' } },
    ]);
  });
  it('maps a completion with the module, skills and spaced-repetition cards', () => {
    const [c] = mapLessonEvent(d('lesson_completed', 'm05-l1'), ctx());
    expect(c!.payload).toMatchObject({ module: 'm05', module_done: false, skills: ['modeling'], cards: ['t:dimension', 't:scd2', 'lq:m05-l1'] });
    const [done] = mapLessonEvent(d('lesson_completed', 'm05-l2'), ctx(['m05-l1']));
    expect(done!.payload).toMatchObject({ module_done: true });
    expect(done!.payload.cards).toEqual([]);
  });
  it('maps the bug hunt to a quiz answer and drops the rest', () => {
    expect(mapLessonEvent(d('bug_hunt', 'm05-l1', { solved: true }), ctx())[0]).toMatchObject({ refId: 'm05-l1:bug', payload: { correct: true } });
    expect(mapLessonEvent(d('section_seen', 'm05-l1', { section: 3 }), ctx())).toEqual([]);
    expect(mapLessonEvent(d('architect_revealed', 'm05-l1'), ctx())).toEqual([]);
    expect(mapLessonEvent(d('quiz_answer', 'm05-l1', {}), ctx())).toEqual([]);
  });
  it('works for a lesson the index does not know', () => {
    const [c] = mapLessonEvent(d('lesson_completed', 'm99-l1'), ctx());
    expect(c).toMatchObject({ refId: 'm99-l1', payload: { cards: [] } });
  });
  it('finds a term in question text and validates slugs', () => {
    expect(findTerm('מה ההבדל בין SCD2 ל-SCD1', ['dimension', 'scd2'])).toBe('scd2');
    expect(findTerm('as of join', ['as-of-join'])).toBe('as-of-join');
    expect(findTerm('שום דבר', ['scd2'])).toBe('');
    expect(findTerm('Slowly Changing', ['scd2'], { scd2: 'slowly changing' })).toBe('scd2');
    expect(slug('ok-1')).toBe('ok-1');
    expect(slug('Bad Slug')).toBeUndefined();
  });
});

describe('resume merge', () => {
  it('keeps the union of two devices', () => {
    const a = { reached: 4, quiz: { q1: 2 }, answer: 'short', rubric: [0] };
    const b = { reached: 7, quiz: { q1: 0, q2: 1 }, completed: '2026-12-14T10:00:00Z', answer: 'a longer written answer', bug: { picked: [3], solved: true }, rubric: [1] };
    const m = mergeLessonState(a, b);
    expect(m.reached).toBe(7);
    expect(m.quiz).toEqual({ q1: 2, q2: 1 }); // the first answer on this device wins
    expect(m.completed).toBe('2026-12-14T10:00:00Z');
    expect(m.answer).toBe('a longer written answer');
    expect(m.bug).toEqual({ picked: [3], solved: true });
    expect(m.rubric).toEqual([0, 1]);
  });
  it('takes the earlier of two completions and is stable when merged twice', () => {
    const m = mergeLessonState({ reached: 10, completed: '2026-12-15T00:00:00Z' }, { reached: 10, completed: '2026-12-14T00:00:00Z' });
    expect(m.completed).toBe('2026-12-14T00:00:00Z');
    expect(sameState(m, mergeLessonState(m, m))).toBe(true);
    expect(mergeLessonState(undefined, { reached: 3 })).toEqual({ reached: 3 });
  });
  it('caps the written answer that is sent to the account', () => {
    expect(packState({ reached: 1, answer: 'x'.repeat(5000) }).answer).toHaveLength(3000);
  });
});
