// DuckDB engine (duckdb-wasm, "blocking" API) in a worker. Entry: bundled to engines/duckdb.worker.js.
//
// The EH wasm (~33 MiB raw) is served as an own static file and compiled with
// instantiateStreaming, so the browser can cache the compiled module and the CDN can
// compress the transfer. Cross-origin isolation is not available on Vercel Hobby by
// default, so the pthread ("coi") bundle is not used and queries run single-threaded.
// The package's `exports` map hides the browser build of the blocking API; the build aliases this name to it.
import * as duckdb from 'duckdb-wasm-browser-blocking';
import { normCell, serve, workerBase } from './common.mjs';

/** @type {any} */
let db = null;
/** @type {any} */
let conn = null;

/** Warm the HTTP cache with progress events; DuckDB then streams the same URL from cache. */
async function download(url, progress) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body) return;
  const reader = res.body.getReader();
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    loaded += value.length;
    progress({ phase: 'download', loaded, total, label: 'DuckDB' });
  }
}

function convert(typeStr, v) {
  if (v === null || v === undefined) return null;
  if (typeStr.startsWith('Date') || typeStr.startsWith('Timestamp')) {
    const ms = typeof v === 'bigint' ? Number(v) : v;
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return String(v);
    const iso = d.toISOString();
    return typeStr.startsWith('Date') ? iso.slice(0, 10) : iso.replace('T', ' ').replace(/\.000Z$/, '').replace('Z', '');
  }
  if (typeStr.startsWith('Decimal')) {
    // Arrow hands decimals over as the unscaled integer; the type string is Decimal[<precision>e+<scale>].
    const scale = Number((/e\+(\d+)/.exec(typeStr) ?? [])[1] ?? 0);
    const n = Number(String(v)) / 10 ** scale;
    return Number.isFinite(n) ? n : String(v);
  }
  return normCell(v);
}

function tableToResult(table, maxRows) {
  const fields = table.schema.fields;
  const columns = fields.map((f) => f.name);
  const types = fields.map((f) => String(f.type));
  const vecs = fields.map((_f, i) => table.getChildAt(i));
  const rowCount = table.numRows;
  const kept = Math.min(rowCount, maxRows);
  const rows = [];
  for (let r = 0; r < kept; r++) {
    const row = new Array(columns.length);
    for (let c = 0; c < columns.length; c++) row[c] = convert(types[c], vecs[c].get(r));
    rows.push(row);
  }
  return { columns, rows, rowCount, truncated: rowCount > kept };
}

serve({
  async init(_payload, progress) {
    if (db) return { engine: 'duckdb' };
    const url = `${workerBase()}duckdb-eh.wasm`;
    await download(url, progress);
    progress({ phase: 'compile', label: 'DuckDB' });
    const bundle = { mainModule: url, mainWorker: null };
    const logger = new duckdb.ConsoleLogger(duckdb.LogLevel.WARNING);
    db = await duckdb.createDuckDB({ mvp: bundle, eh: bundle }, logger, duckdb.BROWSER_RUNTIME);
    await db.instantiate(() => {});
    db.open({});
    conn = db.connect();
    const r = conn.query('select version() as v');
    return { engine: 'duckdb', version: String(r.getChildAt(0).get(0)) };
  },

  load({ statements }) {
    if (!db) throw new Error('engine not initialised');
    // Empty the main schema: views first, then tables.
    const objs = conn.query("select table_name, table_type from information_schema.tables where table_schema = 'main'");
    for (let i = 0; i < objs.numRows; i++) {
      const name = String(objs.getChildAt(0).get(i)).replace(/"/g, '""');
      const kind = String(objs.getChildAt(1).get(i)) === 'VIEW' ? 'VIEW' : 'TABLE';
      conn.query(`DROP ${kind} IF EXISTS "${name}" CASCADE`);
    }
    conn.query('BEGIN TRANSACTION');
    try {
      for (const s of statements) conn.query(s);
      conn.query('COMMIT');
    } catch (e) {
      conn.query('ROLLBACK');
      throw e;
    }
    return { ok: true };
  },

  exec({ sql, maxRows }) {
    if (!conn) throw new Error('engine not initialised');
    const t0 = performance.now();
    try {
      const table = conn.query(sql);
      const res = tableToResult(table, maxRows);
      return { ...res, ms: performance.now() - t0 };
    } catch (e) {
      return { columns: [], rows: [], rowCount: 0, truncated: false, ms: performance.now() - t0, error: e instanceof Error ? e.message : String(e) };
    }
  },
});
