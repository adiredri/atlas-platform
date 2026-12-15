import { describe, expect, it } from 'vitest';
import { applyFilters, DEFAULT_FILTERS, filtersFromParams, filtersToParams, topicCounts } from './filters';
import { normalizeProblem } from './problem';
import { RAW_17, RAW_18 } from './fixtures';

const problems = [normalizeProblem(RAW_17), normalizeProblem(RAW_18)];
const none = {};

describe('filters in the URL', () => {
  it('round-trips and leaves defaults out', () => {
    const f = { ...DEFAULT_FILTERS, difficulty: 'hard' as const, topic: 'join', interview: true, status: 'open' as const, q: ' abc ', module: 'm21' };
    const p = filtersToParams(f);
    expect(p.toString()).toBe('d=hard&t=join&i=1&s=open&q=abc&m=m21');
    expect(filtersFromParams(p)).toEqual({ ...f, q: 'abc' });
    expect(filtersToParams(DEFAULT_FILTERS).toString()).toBe('');
  });

  it('ignores junk in the URL', () => {
    const f = filtersFromParams(new URLSearchParams('d=impossible&s=zzz&m=../etc'));
    expect(f).toEqual(DEFAULT_FILTERS);
  });
});

describe('applyFilters', () => {
  it('filters by difficulty, topic, interview and module', () => {
    expect(applyFilters(problems, { ...DEFAULT_FILTERS, difficulty: 'easy' }, none, {}).map((p) => p.id)).toEqual(['sql-018']);
    expect(applyFilters(problems, { ...DEFAULT_FILTERS, topic: 'deduplication' }, none, {}).map((p) => p.id)).toEqual(['sql-017']);
    expect(applyFilters(problems, { ...DEFAULT_FILTERS, interview: true }, none, {}).map((p) => p.id)).toEqual(['sql-017']);
    expect(applyFilters(problems, { ...DEFAULT_FILTERS, module: 'm21' }, none, {}).map((p) => p.id)).toEqual(['sql-018']);
  });

  it('filters by solved state', () => {
    const progress = { 'sql-017': { attempts: 1, passed: true, assisted: false, hints: 0 } };
    expect(applyFilters(problems, { ...DEFAULT_FILTERS, status: 'done' }, progress, {}).map((p) => p.id)).toEqual(['sql-017']);
    expect(applyFilters(problems, { ...DEFAULT_FILTERS, status: 'open' }, progress, {}).map((p) => p.id)).toEqual(['sql-018']);
  });

  it('searches the title, the id and the Hebrew topic names', () => {
    expect(applyFilters(problems, { ...DEFAULT_FILTERS, q: 'שנייה' }, none, {}).map((p) => p.id)).toEqual(['sql-018']);
    expect(applyFilters(problems, { ...DEFAULT_FILTERS, q: 'sql-017' }, none, {}).map((p) => p.id)).toEqual(['sql-017']);
    expect(applyFilters(problems, { ...DEFAULT_FILTERS, q: 'הסרת כפילויות' }, none, { deduplication: 'הסרת כפילויות' }).map((p) => p.id)).toEqual(['sql-017']);
  });
});

describe('topicCounts', () => {
  it('orders topics by how many problems use them', () => {
    const more = [...problems, normalizeProblem({ ...RAW_18, id: 'sql-019' })];
    expect(topicCounts(more)[0]).toEqual(['join', 2]);
  });
});
