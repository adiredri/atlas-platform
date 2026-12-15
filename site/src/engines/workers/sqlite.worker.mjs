// SQLite engine (sql.js) in a worker. Entry: bundled to engines/sqlite.worker.js.
import initSqlJs from 'sql.js/dist/sql-wasm-browser.js';
import { fetchBytes, normCell, serve, workerBase } from './common.mjs';

/** @type {import('sql.js').Database | null} */
let db = null;
/** @type {any} */
let SQL = null;

serve({
  async init(_payload, progress) {
    if (SQL) return { engine: 'sqlite' };
    const base = workerBase();
    const wasmBinary = await fetchBytes(`${base}sql-wasm-browser.wasm`, (loaded, total) =>
      progress({ phase: 'download', loaded, total, label: 'sql.js' }),
    );
    progress({ phase: 'init', label: 'sql.js' });
    SQL = await initSqlJs({ wasmBinary });
    db = new SQL.Database();
    const r = db.exec('select sqlite_version()');
    return { engine: 'sqlite', version: String(r[0]?.values[0]?.[0] ?? '') };
  },

  load({ statements }) {
    if (!SQL) throw new Error('engine not initialised');
    db?.close();
    db = new SQL.Database();
    db.exec('BEGIN');
    try {
      for (const s of statements) db.exec(s);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    return { ok: true };
  },

  exec({ sql, maxRows }) {
    if (!db) throw new Error('engine not initialised');
    const t0 = performance.now();
    let columns = [];
    let rows = [];
    let rowCount = 0;
    let truncated = false;
    try {
      for (const stmt of db.iterateStatements(sql)) {
        const names = stmt.getColumnNames();
        if (names.length === 0) {
          stmt.step();
          continue;
        }
        const kept = [];
        let n = 0;
        while (stmt.step()) {
          n++;
          if (kept.length < maxRows) kept.push(stmt.get().map(normCell));
        }
        columns = names;
        rows = kept;
        rowCount = n;
        truncated = n > kept.length;
      }
    } catch (e) {
      return { columns: [], rows: [], rowCount: 0, truncated: false, ms: performance.now() - t0, error: e instanceof Error ? e.message : String(e) };
    }
    return { columns, rows, rowCount, truncated, ms: performance.now() - t0 };
  },
});
