import type { Cell, DatasetColumnType, DatasetSpec, DatasetTable, SqlEngineKind } from '../types';

/**
 * Datasets are small JSON files, one per exercise family, in `content/datasets/`.
 * This module turns a dataset into plain SQL statements, so the same data loads
 * into SQLite and DuckDB. Pure functions, shared by the page and the workers.
 */

export function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

export function sqlLiteral(value: Cell, type: DatasetColumnType, engine: SqlEngineKind): string {
  if (value === null || value === undefined) return 'NULL';
  switch (type) {
    case 'INTEGER':
    case 'REAL': {
      const n = typeof value === 'number' ? value : Number(value);
      if (!Number.isFinite(n)) return 'NULL';
      return String(n);
    }
    case 'BOOLEAN': {
      const b = value === true || value === 1 || value === 'true';
      return engine === 'sqlite' ? (b ? '1' : '0') : b ? 'TRUE' : 'FALSE';
    }
    default:
      return `'${String(value).replace(/'/g, "''")}'`;
  }
}

const SQLITE_TYPES: Record<DatasetColumnType, string> = {
  TEXT: 'TEXT',
  INTEGER: 'INTEGER',
  REAL: 'REAL',
  DATE: 'TEXT',
  TIMESTAMP: 'TEXT',
  BOOLEAN: 'INTEGER',
};

export function createTableSql(name: string, table: DatasetTable, engine: SqlEngineKind): string {
  const cols = table.columns
    .map((c) => `${quoteIdent(c.name)} ${engine === 'sqlite' ? SQLITE_TYPES[c.type] : c.type}`)
    .join(', ');
  return `CREATE TABLE ${quoteIdent(name)} (${cols})`;
}

const INSERT_BATCH = 200;

export function insertSql(name: string, table: DatasetTable, engine: SqlEngineKind): string[] {
  const out: string[] = [];
  for (let i = 0; i < table.rows.length; i += INSERT_BATCH) {
    const slice = table.rows.slice(i, i + INSERT_BATCH);
    const values = slice
      .map((row) => {
        if (row.length !== table.columns.length) {
          throw new Error(`dataset table ${name}: row ${i} has ${row.length} cells, expected ${table.columns.length}`);
        }
        return `(${row.map((v, c) => sqlLiteral(v, (table.columns[c] as { type: DatasetColumnType }).type, engine)).join(', ')})`;
      })
      .join(',\n');
    out.push(`INSERT INTO ${quoteIdent(name)} VALUES\n${values}`);
  }
  return out;
}

/** Every statement needed to build the dataset in a fresh database, in order. */
export function buildLoadStatements(dataset: DatasetSpec, engine: SqlEngineKind): string[] {
  const stmts: string[] = [];
  for (const [name, table] of Object.entries(dataset.tables)) {
    stmts.push(createTableSql(name, table, engine));
    stmts.push(...insertSql(name, table, engine));
  }
  stmts.push(...(dataset.setup_sql ?? []));
  return stmts;
}

export interface DatasetFetchOptions {
  /** Absolute URL of the `content/` directory. Defaults to `./content/` next to the page. */
  contentBase?: string;
  fetchImpl?: typeof fetch;
}

/** Load a dataset by name from the artifact's own files. */
export async function loadDataset(name: string, options: DatasetFetchOptions = {}): Promise<DatasetSpec> {
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(name)) throw new Error(`invalid dataset name: ${name}`);
  const doc = (globalThis as { document?: { baseURI?: string } }).document;
  const root = options.contentBase ?? new URL('content/', doc?.baseURI ?? 'http://localhost/').href;
  const base = root.endsWith('/') ? root : `${root}/`;
  const url = new URL(`datasets/${name}.json`, base).href;
  const doFetch = options.fetchImpl ?? fetch;
  const res = await doFetch(url);
  if (!res.ok) throw new Error(`dataset ${name}: HTTP ${res.status}`);
  const data = (await res.json()) as DatasetSpec;
  if (!data || typeof data !== 'object' || typeof data.tables !== 'object') {
    throw new Error(`dataset ${name}: malformed file`);
  }
  return data;
}
