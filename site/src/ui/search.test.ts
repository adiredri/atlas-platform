import { describe, expect, it } from 'vitest';
import { matchScore, normalize, rank } from './search';

describe('search matching', () => {
  it('normalises case, Hebrew points and punctuation', () => {
    expect(normalize('  Delta-Lake  ')).toBe('delta lake');
    expect(normalize('תזמּוֹר')).toBe('תזמור');
  });

  it('requires every word of the query to match somewhere', () => {
    expect(matchScore('delta lake', 'Delta Lake', 'פורמט טבלאות')).toBeGreaterThan(0);
    expect(matchScore('delta kafka', 'Delta Lake')).toBe(0);
  });

  it('matches Hebrew and English fields and aliases', () => {
    expect(matchScore('orchestration', 'תזמור', 'orchestration')).toBeGreaterThan(0);
    expect(matchScore('תזמ', 'תזמור', 'orchestration')).toBeGreaterThan(0);
  });

  it('ranks exact over prefix over substring', () => {
    const exact = matchScore('spark', 'Spark');
    const prefix = matchScore('spark', 'Spark SQL');
    const inner = matchScore('spark', 'PySpark');
    expect(exact).toBeGreaterThan(prefix);
    expect(prefix).toBeGreaterThan(inner);
    expect(inner).toBeGreaterThan(0);
  });

  it('an empty query matches everything', () => {
    expect(matchScore('', 'x')).toBe(1);
  });

  it('rank filters, orders, keeps ties stable and limits', () => {
    const items = ['PySpark', 'Spark', 'Spark SQL', 'Kafka'];
    expect(rank(items, 'spark', (x) => [x])).toEqual(['Spark', 'Spark SQL', 'PySpark']);
    expect(rank(items, 'spark', (x) => [x], 1)).toEqual(['Spark']);
  });
});
