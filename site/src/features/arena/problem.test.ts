import { describe, expect, it } from 'vitest';
import { normalizeProblem, problemNumber, toDiagnosticWhen, toDatasetSpec } from './problem';
import { RAW_17 } from './fixtures';

describe('normalizeProblem', () => {
  it('maps the raw shape to what the arena works with', () => {
    const p = normalizeProblem(RAW_17);
    expect(p.number).toBe(17);
    expect(p.engine).toBe('sqlite');
    expect(p.datasetName).toBe('payments');
    expect(p.solution).toBe('SELECT agent_id, 1 AS net_paid FROM payments;');
    expect(p.check.compare?.mode).toBe('ordered');
    expect(p.check.expected.columns).toEqual(['agent_id', 'net_paid']);
  });

  it('defaults the engine to sqlite and the comparison to unordered', () => {
    const rest: Partial<typeof RAW_17> = { ...RAW_17 };
    delete rest.engine;
    delete rest.compare;
    const p = normalizeProblem(rest as typeof RAW_17);
    expect(p.engine).toBe('sqlite');
    expect(p.check.compare?.mode).toBe('unordered');
  });

  it('reads the older shape: compare inside expected, tables inside setup', () => {
    const rest: Partial<typeof RAW_17> = { ...RAW_17 };
    delete rest.compare;
    delete rest.dataset;
    const p = normalizeProblem({
      ...(rest as typeof RAW_17),
      expected: { columns: ['a'], rows: [[1]], compare: 'tolerance', tolerance: 0.5 },
      setup: { tables: [{ name: 't', columns: [{ name: 'a', type: 'DECIMAL(12,2)' }], rows: [[1]] }] },
    });
    expect(p.check.compare).toMatchObject({ mode: 'tolerance', tolerance: 0.5 });
    expect(p.datasetName).toBeNull();
    expect(p.inlineDataset?.tables.t?.columns[0]?.type).toBe('REAL');
  });

  it('refuses design problems', () => {
    expect(() => normalizeProblem({ ...RAW_17, lang: 'design' })).toThrow(/sql and python/);
  });

  it('keeps the python prelude and epilogue', () => {
    const p = normalizeProblem({ ...RAW_17, lang: 'python', python_prelude: 'X = 1', python_epilogue: 'result = X' });
    expect(p).toMatchObject({ lang: 'python', pythonPrelude: 'X = 1', pythonEpilogue: 'result = X' });
  });

  it('requires an expected result', () => {
    const rest: Partial<typeof RAW_17> = { ...RAW_17 };
    delete rest.expected;
    expect(() => normalizeProblem(rest as typeof RAW_17)).toThrow(/expected/);
  });

  it('turns the legacy cell and count diagnostics into the checker conditions', () => {
    const p = normalizeProblem(RAW_17);
    expect(p.check.diagnostics?.[0]?.when).toEqual({ type: 'cell', key_col: 'agent_id', key: 'AGT001', col: 'net_paid', equals: 2400 });
    expect(p.check.diagnostics?.[1]?.when).toEqual({ type: 'column_count', eq: 1 });
  });
});

describe('toDiagnosticWhen', () => {
  it('keeps a condition that already has a type', () => {
    expect(toDiagnosticWhen({ type: 'order_only' }, 'x')).toEqual({ type: 'order_only' });
  });
  it('combines several legacy keys with all-of', () => {
    expect(toDiagnosticWhen({ row_count: 3, column_count: 2 }, 'x')).toEqual({
      type: 'all',
      of: [
        { type: 'row_count', eq: 3 },
        { type: 'column_count', eq: 2 },
      ],
    });
  });
  it('understands the flag forms', () => {
    expect(toDiagnosticWhen({ duplicate_rows: true }, 'x')).toEqual({ type: 'duplicate_rows' });
    expect(toDiagnosticWhen({ has_nulls: 'net' }, 'x')).toEqual({ type: 'has_nulls', col: 'net' });
  });
});

describe('toDatasetSpec', () => {
  it('accepts tables as a list or as a record', () => {
    const cols = [{ name: 'a', type: 'VARCHAR' }];
    const a = toDatasetSpec('x', { tables: [{ name: 't', columns: cols, rows: [['q']] }] });
    const b = toDatasetSpec('x', { tables: { t: { columns: cols, rows: [['q']] } } });
    expect(a.tables).toEqual(b.tables);
    expect(a.tables.t?.columns[0]?.type).toBe('TEXT');
  });
});

describe('problemNumber', () => {
  it('reads the number from the id', () => {
    expect(problemNumber('sql-042')).toBe(42);
    expect(problemNumber('weird')).toBe(0);
  });
});
