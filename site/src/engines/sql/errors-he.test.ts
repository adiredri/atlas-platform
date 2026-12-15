import { describe, expect, it } from 'vitest';
import { SQL_ERROR_RULES, translateSqlError } from './errors-he';

describe('translateSqlError', () => {
  const cases: [string, 'sqlite' | 'duckdb', RegExp][] = [
    ['Error: no such table: payments', 'sqlite', /הטבלה payments לא קיימת/],
    ['Catalog Error: Table with name payments does not exist!\nDid you mean "pay"?', 'duckdb', /הטבלה payments לא קיימת/],
    ['no such column: amnt', 'sqlite', /העמודה amnt/],
    ['Binder Error: Referenced column "amnt" not found in FROM clause!', 'duckdb', /העמודה "?amnt/],
    ['near "FORM": syntax error', 'sqlite', /ליד "FORM"/],
    ['Parser Error: syntax error at or near "FORM"', 'duckdb', /ליד "FORM"/],
    ['ambiguous column name: agent_id', 'sqlite', /t\.agent_id/],
    ['Binder Error: Ambiguous reference to column name "agent_id" (use: "a.agent_id" or "b.agent_id")', 'duckdb', /agent_id/],
    ['misuse of aggregate: SUM()', 'sqlite', /HAVING/],
    ['aggregate functions are not allowed in the WHERE clause', 'sqlite', /HAVING/],
    ['Binder Error: column "agent_id" must appear in the GROUP BY clause or must be part of an aggregate function.', 'duckdb', /GROUP BY/],
    ['no such function: date_trunc', 'sqlite', /date_trunc/],
    ['Catalog Error: Scalar Function with name datetrunc does not exist!', 'duckdb', /datetrunc/],
    ['UNIQUE constraint failed: t.id', 'sqlite', /t\.id/],
    ['Conversion Error: Could not convert string \'abc\' to INT32', 'duckdb', /TRY_CAST/],
    ['sub-select returns 2 columns - expected 1', 'sqlite', /2 עמודות/],
    ['SELECTs to the left and right of UNION do not have the same number of result columns', 'sqlite', /UNION/],
    ['Binder Error: No function matches the given name and argument types \'sum(VARCHAR)\'. You might need to add explicit type casts.', 'duckdb', /CAST/],
    ['table t already exists', 'sqlite', /כבר קיימת/],
    ['incomplete input', 'sqlite', /נגמרה באמצע/],
    ['unrecognized token: "\'abc"', 'sqlite', /לא מוכר/],
  ];
  it.each(cases)('%s', (raw, engine, expected) => {
    const he = translateSqlError(raw, engine);
    expect(he).toMatch(expected);
    expect(he).not.toMatch(/^השאילתה נכשלה/);
  });

  it('knows more than thirty rules', () => {
    expect(SQL_ERROR_RULES.length).toBeGreaterThanOrEqual(30);
  });

  it('points at the DuckDB engine for dialect gaps', () => {
    const syntax = 'near "ROW_NUMBER": syntax error';
    expect(translateSqlError(syntax, 'sqlite', 'SELECT * FROM t QUALIFY ROW_NUMBER() OVER () = 1')).toMatch(/DuckDB/);
    expect(translateSqlError(syntax, 'sqlite', 'MERGE INTO t USING s ON 1=1 WHEN MATCHED THEN DELETE')).toMatch(/MERGE/);
    expect(translateSqlError(syntax, 'sqlite', 'SELECT 1')).toMatch(/שגיאת תחביר/);
  });

  it('falls back to the original message', () => {
    expect(translateSqlError('something exotic', 'sqlite')).toBe('השאילתה נכשלה: something exotic');
  });
});
