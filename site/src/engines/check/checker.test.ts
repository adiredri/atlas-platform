import { describe, expect, it } from 'vitest';
import type { CheckSpec } from '../types';
import { cellsEqual, check } from './checker';

const spec: CheckSpec = {
  expected: { columns: ['agent_id', 'net_paid'], rows: [['A-1042', 1200], ['A-7', 680], ['A-311', 610]] },
  compare: { mode: 'ordered' },
  diagnostics: [
    { when: { type: 'column_count', ne: 2 }, message_he: 'שתי עמודות' },
    { when: { type: 'cell', key_col: 'agent_id', key: 'A-1042', col: 'net_paid', equals: 2400 }, message_he: 'נספר פעמיים' },
    { when: { type: 'all', of: [{ type: 'row_count', gt: 3 }, { type: 'duplicate_rows' }] }, message_he: 'כפילויות' },
  ],
};
const good = { columns: ['agent_id', 'net_paid'], rows: [['A-1042', 1200], ['A-7', 680], ['A-311', 610]] };

describe('cellsEqual', () => {
  it('compares numbers with tolerance, strings exactly, null only with null', () => {
    expect(cellsEqual(1200.0000001, 1200)).toBe(true);
    expect(cellsEqual(1200.01, 1200)).toBe(false);
    expect(cellsEqual(1200.01, 1200, 0.05)).toBe(true);
    expect(cellsEqual('1200', 1200)).toBe(true);
    expect(cellsEqual('a', 'A')).toBe(false);
    expect(cellsEqual(null, 0)).toBe(false);
    expect(cellsEqual(null, null)).toBe(true);
    expect(cellsEqual(true, 1)).toBe(true);
  });
});

describe('check', () => {
  it('accepts the right answer, with column names compared case-insensitively', () => {
    expect(check(spec, good).kind).toBe('correct');
    expect(check(spec, { ...good, columns: ['AGENT_ID', 'Net_Paid'] }).ok).toBe(true);
  });

  it('asks for a result when there is none', () => {
    expect(check(spec, null).kind).toBe('no_result');
    expect(check(spec, { columns: [], rows: [] }).kind).toBe('no_result');
  });

  it('uses the first matching custom diagnostic', () => {
    const wrong = { columns: ['agent_id', 'net_paid'], rows: [['A-1042', 2400], ['A-7', 680], ['A-311', 610]] };
    const v = check(spec, wrong);
    expect(v).toMatchObject({ ok: false, kind: 'diagnostic', diagnosticIndex: 1, message_he: 'נספר פעמיים' });
    expect(check(spec, { columns: ['a'], rows: [[1]] }).message_he).toBe('שתי עמודות');
  });

  it('supports all/any and duplicate_rows', () => {
    const dup = { columns: ['agent_id', 'net_paid'], rows: [['A-1', 1], ['A-1', 1], ['A-1', 1], ['A-2', 2]] };
    expect(check(spec, dup).message_he).toBe('כפילויות');
  });

  it('never leaks expected values in generic feedback', () => {
    const plain: CheckSpec = { expected: spec.expected, compare: { mode: 'ordered' } };
    const wrong = { columns: ['agent_id', 'net_paid'], rows: [['A-1042', 1], ['A-7', 2], ['A-311', 3]] };
    const v = check(plain, wrong);
    expect(v.kind).toBe('values');
    expect(v.message_he).toMatch(/3 מתוך 3/);
    expect(v.message_he).not.toMatch(/1200|680|610/);
  });

  it('distinguishes row count, column count, names and order', () => {
    const plain: CheckSpec = { expected: spec.expected, compare: { mode: 'ordered' } };
    expect(check(plain, { columns: ['agent_id'], rows: [] }).kind).toBe('column_count');
    expect(check(plain, { columns: ['agent_id', 'total'], rows: good.rows }).kind).toBe('column_names');
    expect(check(plain, { columns: ['net_paid', 'agent_id'], rows: good.rows }).kind).toBe('column_names');
    expect(check(plain, { columns: good.columns, rows: good.rows.slice(0, 2) }).kind).toBe('row_count');
    const swapped = { columns: good.columns, rows: [good.rows[1]!, good.rows[0]!, good.rows[2]!] };
    expect(check(plain, swapped).kind).toBe('order');
  });

  it('unordered mode ignores order; tolerance mode forgives rounding', () => {
    const swapped = { columns: good.columns, rows: [good.rows[2]!, good.rows[0]!, good.rows[1]!] };
    expect(check({ expected: spec.expected, compare: { mode: 'unordered' } }, swapped).ok).toBe(true);
    const rounded = { columns: good.columns, rows: [['A-1042', 1200.004], ['A-7', 679.996], ['A-311', 610]] };
    expect(check({ expected: spec.expected, compare: { mode: 'unordered' } }, rounded).ok).toBe(false);
    expect(check({ expected: spec.expected, compare: { mode: 'tolerance' } }, rounded).ok).toBe(true);
  });

  it('can ignore column names or column order', () => {
    const renamed = { columns: ['a', 'b'], rows: good.rows };
    expect(check({ expected: spec.expected, compare: { ignore_column_names: true } }, renamed).ok).toBe(true);
    const reordered = { columns: ['net_paid', 'agent_id'], rows: good.rows.map(([a, b]) => [b!, a!]) };
    expect(check({ expected: spec.expected, compare: { ignore_column_order: true } }, reordered).ok).toBe(true);
  });

  it('handles duplicates as a multiset', () => {
    const dupExpected: CheckSpec = { expected: { columns: ['a'], rows: [[1], [1], [2]] }, compare: { mode: 'unordered' } };
    expect(check(dupExpected, { columns: ['a'], rows: [[1], [2], [2]] }).ok).toBe(false);
    expect(check(dupExpected, { columns: ['a'], rows: [[2], [1], [1]] }).ok).toBe(true);
  });

  it('order_only diagnostic fires on a sorted-wrong result', () => {
    const withOrder: CheckSpec = {
      expected: spec.expected,
      compare: { mode: 'ordered' },
      diagnostics: [{ when: { type: 'order_only' }, message_he: 'מיין מהגבוה לנמוך' }],
    };
    const swapped = { columns: good.columns, rows: [good.rows[1]!, good.rows[0]!, good.rows[2]!] };
    expect(check(withOrder, swapped).message_he).toBe('מיין מהגבוה לנמוך');
  });
});
