import { describe, expect, it } from 'vitest';
import { flatten, formatClock, planMock, rng, scoreAnswer, stageRemainingMs, summarizeMock } from './mock';
import type { BankQuestion, Round } from './types';

const rounds: Round[] = ['sql', 'python', 'modeling', 'system-design', 'behavioral', 'ai-design'].map((id) => ({
  id,
  he: id,
  en: id,
  asks: '',
  practice: '',
  depth: { engineer: id === 'ai-design' ? 0 : 3, ai_architect: id === 'sql' ? 0 : 2 },
}));
let n = 0;
const q = (round: string, level: 1 | 2 | 3 | 4 | 5, extra: Partial<BankQuestion> = {}): BankQuestion => ({
  id: `iq-${round.slice(0, 3)}-${String(++n).padStart(2, '0')}`,
  round,
  level,
  q: 'שאלה',
  model_answer: 'תשובה',
  rubric: ['א', 'ב', 'ג'],
  skills: [round],
  ...extra,
});
const bank: BankQuestion[] = [
  ...['sql', 'python', 'modeling'].flatMap((r) => [q(r, 1), q(r, 2), q(r, 3), q(r, 4)]),
  q('system-design', 4),
  q('system-design', 5),
  q('behavioral', 2),
  q('ai-design', 3),
];

describe('planMock', () => {
  it('builds three stages that add up to 45 minutes', () => {
    const p = planMock(bank, rounds, 'engineer', { seed: 3 });
    expect(p.stages.map((s) => s.id)).toEqual(['warm', 'core', 'design']);
    expect(p.minutes).toBe(45);
    expect(p.stages[0]!.questions).toHaveLength(3);
    expect(p.stages[1]!.questions).toHaveLength(4);
    expect(p.stages[2]!.questions).toHaveLength(2);
  });
  it('never repeats a question and keeps warm-up easy and from different rounds', () => {
    const p = planMock(bank, rounds, 'engineer', { seed: 9 });
    const ids = p.stages.flatMap((s) => s.questions.map((x) => x.id));
    expect(new Set(ids).size).toBe(ids.length);
    const warm = p.stages[0]!.questions;
    expect(warm.every((x) => x.level <= 2)).toBe(true);
    expect(new Set(warm.map((x) => x.round)).size).toBe(warm.length);
  });
  it('is deterministic for one seed and differs between seeds', () => {
    const a = planMock(bank, rounds, 'engineer', { seed: 1 }).stages.flatMap((s) => s.questions.map((x) => x.id));
    const b = planMock(bank, rounds, 'engineer', { seed: 1 }).stages.flatMap((s) => s.questions.map((x) => x.id));
    const c = planMock(bank, rounds, 'engineer', { seed: 2 }).stages.flatMap((s) => s.questions.map((x) => x.id));
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });
  it('skips rounds that the role is not asked about and honours role-only questions', () => {
    const p = planMock([...bank, q('sql', 3, { roles: ['analyst'] })], rounds, 'ai_architect', { seed: 4 });
    const all = p.stages.flatMap((s) => s.questions);
    expect(all.some((x) => x.round === 'sql')).toBe(false);
    expect(['system-design', 'ai-design']).toContain(p.stages[2]!.questions[0]!.round);
  });
  it('puts questions on weak skills first inside the core stage', () => {
    const p = planMock(bank, rounds, 'engineer', { seed: 5, weakSkills: ['modeling'] });
    expect(p.stages[1]!.questions.filter((x) => x.round === 'modeling').length).toBeGreaterThanOrEqual(2);
  });
  it('gives fewer questions, not an error, when the bank is small', () => {
    const p = planMock(bank.slice(0, 2), rounds, 'engineer');
    expect(p.stages.flatMap((s) => s.questions).length).toBeLessThanOrEqual(2);
  });
});

describe('scoring', () => {
  it('scores a rubric as a percentage and caps it', () => {
    expect(scoreAnswer(2, 4)).toBe(50);
    expect(scoreAnswer(9, 4)).toBe(100);
    expect(scoreAnswer(0, 0)).toBe(0);
  });
  it('lists topics to review from answers under 60%', () => {
    const p = planMock(bank, rounds, 'engineer', { seed: 3 });
    const qs = p.stages.flatMap((s) => s.questions);
    const scores = Object.fromEntries(qs.map((x, i) => [x.id, i === 0 ? 20 : 90]));
    const r = summarizeMock(p, { scores });
    expect(r.weakQuestions.map((x) => x.id)).toEqual([qs[0]!.id]);
    expect(r.of).toBe(qs.length);
    expect(r.total).toBeGreaterThan(60);
  });
  it('rng stays in [0,1)', () => {
    const r = rng(7);
    for (let i = 0; i < 50; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('the clock', () => {
  it('runs the stages back to back', () => {
    const p = planMock(bank, rounds, 'engineer', { seed: 3 });
    const t0 = '2026-12-15T10:00:00.000Z';
    const at = (min: number) => new Date(t0).getTime() + min * 60_000;
    expect(stageRemainingMs(p, t0, 'warm', at(4))).toBe(6 * 60_000);
    expect(stageRemainingMs(p, t0, 'core', at(4))).toBe(26 * 60_000);
    expect(stageRemainingMs(p, t0, 'design', at(40))).toBe(5 * 60_000);
    expect(stageRemainingMs(p, t0, 'warm', at(20))).toBeLessThan(0);
  });
  it('skips the time of an empty stage and flattens in asking order', () => {
    const p = planMock(bank, rounds, 'engineer', { seed: 3 });
    const empty = { ...p, stages: [{ ...p.stages[0]!, questions: [] }, p.stages[1]!, p.stages[2]!] };
    expect(stageRemainingMs(empty, '2026-12-15T10:00:00.000Z', 'core', new Date('2026-12-15T10:00:00.000Z').getTime())).toBe(20 * 60_000);
    expect(flatten(p).map((x) => x.stage.id)).toEqual([...Array(3).fill('warm'), ...Array(4).fill('core'), ...Array(2).fill('design')]);
    expect(formatClock(125_000)).toBe('2:05');
    expect(formatClock(-5)).toBe('0:00');
  });
});
