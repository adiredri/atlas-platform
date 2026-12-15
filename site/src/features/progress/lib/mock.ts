import { useSyncExternalStore } from 'react';
import type { BankQuestion, Round } from './types';

/** A mock interview is 45 minutes in three stages. The plan is a pure function of the bank, the role and a seed. */

export interface MockStage {
  id: 'warm' | 'core' | 'design';
  title: string;
  minutes: number;
  questions: BankQuestion[];
}
export interface MockPlan {
  roleId: string;
  stages: MockStage[];
  minutes: number;
}

/** A small deterministic generator (mulberry32), so a plan can be rebuilt from its seed and tested. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(xs: readonly T[], rand: () => number): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export interface PlanOptions {
  /** skills the learner is weak in: questions on them go first inside a stage */
  weakSkills?: readonly string[];
  seed?: number;
}

const TECH_EXCLUDED = new Set(['behavioral', 'management', 'stakeholders']);

/**
 * Stage 1 "warm-up" (10 min): three easy questions from different rounds the role is asked about.
 * Stage 2 "core" (20 min): four medium to hard technical questions, weak skills first.
 * Stage 3 "design and people" (15 min): one design question and one behavioral or management question.
 * A question is never used twice; a stage with fewer questions available just gets fewer.
 */
export function planMock(bank: readonly BankQuestion[], rounds: readonly Round[], roleId: string, opts: PlanOptions = {}): MockPlan {
  const rand = rng(opts.seed ?? 1);
  const depth = new Map(rounds.map((r) => [r.id, r.depth?.[roleId] ?? 0]));
  const eligible = bank.filter((q) => (depth.get(q.round) ?? 0) > 0 && (!q.roles || q.roles.includes(roleId)));
  const weak = new Set(opts.weakSkills ?? []);
  const used = new Set<string>();

  const take = (pool: BankQuestion[], n: number, distinctRounds: boolean): BankQuestion[] => {
    const rank = (q: BankQuestion) => (q.skills.some((s) => weak.has(s)) ? 1 : 0) * 2 + (depth.get(q.round) ?? 0);
    const sorted = shuffle(pool, rand).sort((a, b) => rank(b) - rank(a));
    const out: BankQuestion[] = [];
    const rs = new Set<string>();
    for (const q of sorted) {
      if (out.length >= n) break;
      if (used.has(q.id) || (distinctRounds && rs.has(q.round))) continue;
      out.push(q);
      rs.add(q.round);
      used.add(q.id);
    }
    return out;
  };

  const technical = eligible.filter((q) => !TECH_EXCLUDED.has(q.round) && q.round !== 'system-design' && q.round !== 'ai-design');
  const warm = take(technical.filter((q) => q.level <= 2), 3, true);
  const core = take(technical.filter((q) => q.level >= 2 && q.level <= 4), 4, false);
  const design = [
    ...take(eligible.filter((q) => q.round === 'system-design' || q.round === 'ai-design'), 1, false),
    ...take(eligible.filter((q) => TECH_EXCLUDED.has(q.round)), 1, false),
  ];
  const stages: MockStage[] = [
    { id: 'warm', title: 'חימום', minutes: 10, questions: warm },
    { id: 'core', title: 'שאלות ליבה', minutes: 20, questions: core },
    { id: 'design', title: 'תכנון ואנשים', minutes: 15, questions: design },
  ];
  return { roleId, stages, minutes: stages.reduce((s, x) => s + (x.questions.length ? x.minutes : 0), 0) };
}

/** Self-scoring: each rubric line ticked counts; the stage score is the share of ticks. */
export function scoreAnswer(ticked: number, rubricSize: number): number {
  return rubricSize === 0 ? 0 : Math.round((Math.min(ticked, rubricSize) / rubricSize) * 100);
}

export interface MockResult {
  /** question id -> percent of the rubric the learner ticked */
  scores: Record<string, number>;
}
export function summarizeMock(plan: MockPlan, result: MockResult) {
  const all = plan.stages.flatMap((s) => s.questions);
  const answered = all.filter((q) => q.id in result.scores);
  const total = answered.length ? Math.round(answered.reduce((s, q) => s + (result.scores[q.id] ?? 0), 0) / answered.length) : 0;
  const weakQuestions = answered.filter((q) => (result.scores[q.id] ?? 0) < 60);
  const topics = [...new Set(weakQuestions.flatMap((q) => q.terms ?? []))].slice(0, 8);
  const skills = [...new Set(weakQuestions.flatMap((q) => q.skills))];
  return { total, answered: answered.length, of: all.length, weakQuestions, topics, skills };
}

/* The number of finished mock interviews, on this device (it feeds one achievement). */
const KEY = 'atlas.mock.v1';
const listeners = new Set<() => void>();
export const mockCount = (): number => {
  try {
    return Number(localStorage.getItem(KEY)) || 0;
  } catch {
    return 0;
  }
};
export function bumpMockCount() {
  try {
    localStorage.setItem(KEY, String(mockCount() + 1));
  } catch {
    /* private mode: not counted */
  }
  listeners.forEach((l) => l());
}
export const useMockCount = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), mockCount, () => 0);

/* ───────── a run in progress, kept on this device so a closed tab can be resumed ───────── */

export interface MockRun {
  roleId: string;
  seed: number;
  weak: string[];
  startedAt: string;
  /** index into the flat list of questions */
  i: number;
  scores: Record<string, number>;
}
const RUN_KEY = 'atlas.mock.run.v1';
export function loadRun(): MockRun | null {
  try {
    const r = JSON.parse(localStorage.getItem(RUN_KEY) ?? 'null') as MockRun | null;
    return r && typeof r.seed === 'number' && typeof r.i === 'number' && r.scores ? r : null;
  } catch {
    return null;
  }
}
export function saveRun(r: MockRun | null) {
  try {
    if (r) localStorage.setItem(RUN_KEY, JSON.stringify(r));
    else localStorage.removeItem(RUN_KEY);
  } catch {
    /* private mode: the run cannot be resumed after closing the tab */
  }
}

/** The questions of a plan in the order they are asked, each with its stage. */
export function flatten(plan: MockPlan): Array<{ stage: MockStage; q: BankQuestion }> {
  return plan.stages.flatMap((stage) => stage.questions.map((q) => ({ stage, q })));
}

/** Milliseconds left in a stage: the stages run back to back, each with its own minutes (empty stages take no time). */
export function stageRemainingMs(plan: MockPlan, startedAt: string, stageId: MockStage['id'], now: number): number {
  let end = new Date(startedAt).getTime();
  for (const s of plan.stages) {
    if (s.questions.length) end += s.minutes * 60_000;
    if (s.id === stageId) return end - now;
  }
  return 0;
}

export function formatClock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
