import { describe, expect, it } from 'vitest';
import type { WorkerLike } from '../rpc';
import type { DatasetSpec } from '../types';
import { SqlEngine } from './engine';

/** A worker that behaves like the real ones, minus the database. */
function fakeWorkerFactory(log: string[], hangOn?: (sql: string) => boolean) {
  return (): WorkerLike => {
    const w: WorkerLike = {
      onmessage: null,
      onerror: null,
      terminate: () => log.push('terminate'),
      postMessage: (m) => {
        const { id, op, payload } = m as { id: number; op: string; payload: { sql?: string; statements?: string[] } };
        log.push(op === 'exec' ? `exec:${payload.sql}` : op === 'load' ? `load:${payload.statements?.length}` : op);
        if (op === 'exec' && hangOn?.(payload.sql as string)) return;
        queueMicrotask(() => {
          const value =
            op === 'exec'
              ? payload.sql?.includes('bad')
                ? { columns: [], rows: [], rowCount: 0, truncated: false, ms: 1, error: 'no such table: bad' }
                : { columns: ['n'], rows: [[1]], rowCount: 1, truncated: false, ms: 2 }
              : { ok: true };
          w.onmessage?.({ data: { id, ok: true, value } });
        });
      },
    };
    return w;
  };
}

const dataset: DatasetSpec = {
  name: 't',
  tables: { t: { columns: [{ name: 'a', type: 'INTEGER' }], rows: [[1], [2]] } },
};

describe('SqlEngine', () => {
  it('initialises once, loads the dataset, and runs', async () => {
    const log: string[] = [];
    const db = new SqlEngine({ kind: 'sqlite', spawn: fakeWorkerFactory(log) });
    await db.load(dataset);
    const r = await db.run('select 1');
    expect(r.error_he).toBeNull();
    expect(r.rows).toEqual([[1]]);
    expect(log).toEqual(['init', 'load:2', 'exec:select 1']);
    await db.run('select 2');
    expect(log.filter((l) => l === 'init')).toHaveLength(1);
  });

  it('translates engine errors to Hebrew without throwing', async () => {
    const db = new SqlEngine({ kind: 'sqlite', spawn: fakeWorkerFactory([]) });
    const r = await db.run('select * from bad');
    expect(r.error_he).toContain('bad');
    expect(r.error_raw).toBe('no such table: bad');
    expect(r.rows).toEqual([]);
  });

  it('a timed-out query returns a Hebrew message, then the next call re-initialises and reloads the dataset', async () => {
    const log: string[] = [];
    const db = new SqlEngine({ kind: 'duckdb', spawn: fakeWorkerFactory(log, (s) => s.includes('forever')), timeoutMs: 50 });
    await db.load(dataset);
    const r = await db.run('select forever', { timeoutMs: 30 });
    expect(r.error_he).toMatch(/שניות/);
    const ok = await db.run('select 1');
    expect(ok.error_he).toBeNull();
    expect(log).toEqual(['init', 'load:2', 'exec:select forever', 'terminate', 'init', 'load:2', 'exec:select 1']);
  });

  it('serialises concurrent calls', async () => {
    const log: string[] = [];
    const db = new SqlEngine({ kind: 'sqlite', spawn: fakeWorkerFactory(log) });
    await Promise.all([db.run('select 1'), db.run('select 2'), db.run('select 3')]);
    expect(log).toEqual(['init', 'exec:select 1', 'exec:select 2', 'exec:select 3']);
  });
});
