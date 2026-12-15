import { describe, expect, it } from 'vitest';
import type { DatasetSpec } from '../types';
import { buildLoadStatements, loadDataset, quoteIdent, sqlLiteral } from './dataset';

const ds: DatasetSpec = {
  name: 'x',
  tables: {
    pay: {
      columns: [
        { name: 'id', type: 'TEXT' },
        { name: 'amt', type: 'REAL' },
        { name: 'paid', type: 'BOOLEAN' },
        { name: 'd', type: 'DATE' },
      ],
      rows: [
        ["O'Brien", 1.5, true, '2026-01-02'],
        [null, 2, false, null],
      ],
    },
  },
  setup_sql: ['CREATE VIEW v AS SELECT * FROM pay'],
};

describe('dataset statements', () => {
  it('escapes identifiers and strings', () => {
    expect(quoteIdent('a"b')).toBe('"a""b"');
    expect(sqlLiteral("it's", 'TEXT', 'sqlite')).toBe("'it''s'");
    expect(sqlLiteral(null, 'INTEGER', 'duckdb')).toBe('NULL');
    expect(sqlLiteral(Number.NaN, 'REAL', 'duckdb')).toBe('NULL');
  });

  it('maps column types per engine', () => {
    const lite = buildLoadStatements(ds, 'sqlite');
    const duck = buildLoadStatements(ds, 'duckdb');
    expect(lite[0]).toBe('CREATE TABLE "pay" ("id" TEXT, "amt" REAL, "paid" INTEGER, "d" TEXT)');
    expect(duck[0]).toBe('CREATE TABLE "pay" ("id" TEXT, "amt" REAL, "paid" BOOLEAN, "d" DATE)');
    expect(lite[1]).toContain("('O''Brien', 1.5, 1, '2026-01-02')");
    expect(duck[1]).toContain('(NULL, 2, FALSE, NULL)');
    expect(lite.at(-1)).toBe('CREATE VIEW v AS SELECT * FROM pay');
  });

  it('batches inserts and rejects ragged rows', () => {
    const big: DatasetSpec = { name: 'b', tables: { t: { columns: [{ name: 'a', type: 'INTEGER' }], rows: Array.from({ length: 450 }, (_, i) => [i]) } } };
    expect(buildLoadStatements(big, 'sqlite')).toHaveLength(1 + 3);
    const ragged: DatasetSpec = { name: 'r', tables: { t: { columns: [{ name: 'a', type: 'INTEGER' }], rows: [[1, 2]] } } };
    expect(() => buildLoadStatements(ragged, 'sqlite')).toThrow(/expected 1/);
  });

  it('loadDataset validates the name and the payload', async () => {
    await expect(loadDataset('../etc/passwd')).rejects.toThrow(/invalid dataset name/);
    const ok = await loadDataset('payments', {
      contentBase: 'http://h/content',
      fetchImpl: (async (url: string) => {
        expect(url).toBe('http://h/content/datasets/payments.json');
        return new Response(JSON.stringify(ds));
      }) as unknown as typeof fetch,
    });
    expect(ok.tables.pay).toBeDefined();
    await expect(
      loadDataset('payments', { contentBase: 'http://h/', fetchImpl: (async () => new Response('{}')) as unknown as typeof fetch }),
    ).rejects.toThrow(/malformed/);
  });
});
