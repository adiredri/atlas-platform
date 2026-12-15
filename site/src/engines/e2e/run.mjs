#!/usr/bin/env node
// End-to-end check of the engines in a real Chromium, under a Content-Security-Policy as strict as
// the one vercel.json ships. Also records the measurements quoted in docs/adr/0015-course-runtime.md.
//
//   node e2e/run.mjs [--only sqlite,duckdb,python] [--wheel-cache DIR] [--throttle 4]
//
// Needs `playwright` resolvable from this directory (CI installs it) and a Chromium.
// Python runs from the self-hosted copy of Pyodide, because CI and sandboxes may not reach the CDN.

import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
const arg = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const only = new Set((arg('only', 'sqlite,duckdb,python,checker') || '').split(','));
const throttle = Number(arg('throttle', '1'));
const dist = path.join(here, '.dist');

// ---------- build ----------
await mkdir(dist, { recursive: true });
const prep = spawnSync(
  process.execPath,
  [path.join(root, 'scripts', 'prepare-assets.mjs'), '--out', path.join(dist, 'engines'), ...(only.has('python') ? ['--python-selfhost'] : []), ...(arg('wheel-cache') ? ['--wheel-cache', arg('wheel-cache')] : [])],
  { stdio: 'inherit' },
);
if (prep.status !== 0) process.exit(prep.status ?? 1);
await build({
  entryPoints: [path.join(here, 'harness', 'harness.ts')],
  outfile: path.join(dist, 'harness.js'),
  bundle: true,
  format: 'iife',
  target: 'es2022',
  logLevel: 'warning',
});

// ---------- server (CSP mirrors vercel.json) ----------
const CSP = process.env.E2E_CSP ?? [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net/pyodide/",
  "worker-src 'self'",
  "connect-src 'self' https://cdn.jsdelivr.net/pyodide/",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "img-src 'self' data:",
].join('; ');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.zip': 'application/zip', '.whl': 'application/octet-stream' };
const served = []; // bytes actually sent, per url
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  let file;
  if (url.pathname === '/' ) file = path.join(here, 'harness', 'index.html');
  else if (url.pathname === '/harness.js') file = path.join(dist, 'harness.js');
  else if (url.pathname.startsWith('/engines/')) file = path.join(dist, url.pathname);
  else if (url.pathname.startsWith('/content/')) file = path.join(here, 'fixtures', url.pathname);
  if (!file || !existsSync(file) || file.includes('..')) {
    res.writeHead(404).end('not found');
    return;
  }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'content-security-policy': CSP, 'cache-control': 'no-store' });
  served.push(url.pathname);
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;

// ---------- browser ----------
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('@playwright/test'));
}
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true });
const page = await context.newPage();
const cspViolations = [];
page.on('console', (m) => {
  const t = m.text();
  if (/Content Security Policy|violates the following/i.test(t)) cspViolations.push(t);
});
page.on('pageerror', (e) => cspViolations.push(`pageerror: ${e.message}`));
if (throttle > 1) {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
}
await page.goto(origin + '/');
await page.waitForFunction(() => document.body.dataset.ready === '1');

// ---------- tiny test harness ----------
const results = [];
const measurements = {};
let failed = 0;
async function test(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - t0 });
    console.log(`  ok   ${name} (${Date.now() - t0} ms)`);
  } catch (e) {
    failed++;
    results.push({ name, ok: false, error: String(e?.message ?? e) });
    console.log(`  FAIL ${name}\n       ${String(e?.message ?? e).split('\n').join('\n       ')}`);
  }
}
const eq = (a, b, msg) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg ?? 'not equal'}\n  got:      ${JSON.stringify(a)}\n  expected: ${JSON.stringify(b)}`);
};
const truthy = (v, msg) => {
  if (!v) throw new Error(msg ?? 'expected truthy');
};
const problem = JSON.parse(await readFile(path.join(here, 'fixtures', 'problem-net-paid.json'), 'utf8'));
const evaluate = (fn, arg) => page.evaluate(fn, arg);

// ---------- SQL (both engines share one suite) ----------
async function sqlSuite(kind) {
  console.log(`\n[${kind}]`);
  const m = (measurements[kind] = {});
  const cfg = { kind, assetBase: `${origin}/engines/`, dataset: { contentBase: `${origin}/content/` }, timeoutMs: 4000 };
  await evaluate((c) => { window.db = window.atlas.createSqlEngine(c); }, cfg);

  await test(`${kind}: cold start`, async () => {
    const before = served.length;
    const t0 = Date.now();
    await evaluate(() => window.db.ready());
    m.coldStartMs = Date.now() - t0;
    m.requests = served.slice(before);
    m.version = await evaluate(() => window.db.version);
  });
  await test(`${kind}: loads dataset by name`, async () => {
    const t0 = Date.now();
    await evaluate(() => window.db.load('payments_raw'));
    m.loadDatasetMs = Date.now() - t0;
  });
  await test(`${kind}: runs the golden solution and the checker accepts it`, async () => {
    const r = await evaluate((sql) => window.db.run(sql), problem.solution_sql);
    eq(r.error_he, null, r.error_raw ?? '');
    eq(r.columns, ['agent_id', 'net_paid']);
    const verdict = await evaluate(([spec, res]) => window.atlas.check(spec, res), [problem.check, r]);
    eq(verdict.ok, true, verdict.message_he);
    m.simpleQueryMs = r.ms;
  });
  await test(`${kind}: the naive query is explained by a diagnostic`, async () => {
    const r = await evaluate((sql) => window.db.run(sql), problem.naive_sql);
    const verdict = await evaluate(([spec, res]) => window.atlas.check(spec, res), [problem.check, r]);
    eq(verdict.ok, false);
    eq(verdict.kind, 'diagnostic');
    truthy(/2400/.test(verdict.message_he), verdict.message_he);
  });
  await test(`${kind}: window functions, CTE, aggregates with FILTER`, async () => {
    const r = await evaluate(() => window.db.run(`
      WITH x AS (SELECT agent_id, net_payment_amount AS a, SUM(net_payment_amount) OVER (PARTITION BY agent_id ORDER BY updated_at) AS running FROM fact_payments_raw)
      SELECT agent_id, COUNT(*) FILTER (WHERE a > 500) AS big, MAX(running) AS peak FROM x GROUP BY agent_id ORDER BY agent_id`));
    eq(r.error_he, null, r.error_raw ?? '');
    eq(r.rows.length, 3);
  });
  await test(`${kind}: multi-statement scripts return the last result`, async () => {
    const r = await evaluate(() => window.db.run(`CREATE TABLE tmp_t(a INTEGER); INSERT INTO tmp_t VALUES (1),(2),(3); SELECT SUM(a) AS s FROM tmp_t;`));
    eq(r.error_he, null, r.error_raw ?? '');
    eq(r.rows, [[6]]);
  });
  await test(`${kind}: reset() restores the dataset`, async () => {
    await evaluate(() => window.db.reset());
    const r = await evaluate(() => window.db.run('SELECT COUNT(*) AS n FROM tmp_t'));
    truthy(r.error_he !== null, 'tmp_t should be gone after reset');
  });
  await test(`${kind}: unknown table is explained in Hebrew`, async () => {
    const r = await evaluate(() => window.db.run('SELECT * FROM no_such_table'));
    truthy(r.error_he && /no_such_table/.test(r.error_he) && /[א-ת]/.test(r.error_he), r.error_he ?? 'no error');
  });
  await test(`${kind}: unknown column is explained in Hebrew`, async () => {
    const r = await evaluate(() => window.db.run('SELECT nope FROM fact_payments_raw'));
    truthy(r.error_he && /nope/.test(r.error_he) && /[א-ת]/.test(r.error_he), r.error_he ?? 'no error');
  });
  await test(`${kind}: syntax error is explained in Hebrew`, async () => {
    const r = await evaluate(() => window.db.run('SELEC 1'));
    truthy(r.error_he && /[א-ת]/.test(r.error_he), r.error_he ?? 'no error');
    truthy(!r.error_he.startsWith('השאילתה נכשלה'), `fell through to the generic message: ${r.error_he}`);
  });
  await test(`${kind}: row cap truncates and reports the real count`, async () => {
    const r = await evaluate(() => window.db.run('WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i < 2500) SELECT i FROM n', { maxRows: 100 }));
    eq(r.error_he, null, r.error_raw ?? '');
    eq([r.rows.length, r.rowCount, r.truncated], [100, 2500, true]);
  });
  await test(`${kind}: a runaway query is stopped, and the engine recovers with its dataset`, async () => {
    const runaway = kind === 'sqlite'
      ? 'WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n) SELECT COUNT(*) FROM n'
      : 'SELECT COUNT(*) FROM range(100000000000) a, range(1000) b';
    const t0 = Date.now();
    const r = await evaluate((sql) => window.db.run(sql, { timeoutMs: 1500 }), runaway);
    m.timeoutKillMs = Date.now() - t0;
    truthy(r.error_he && /שניות/.test(r.error_he), `no timeout message: ${r.error_he}`);
    const t1 = Date.now();
    const again = await evaluate(() => window.db.run('SELECT COUNT(*) AS n FROM fact_payments_raw'));
    m.recoveryMs = Date.now() - t1;
    eq(again.rows, [[9]], again.error_he ?? '');
  });
  if (kind === 'sqlite') {
    await test('sqlite: QUALIFY gets a dialect hint', async () => {
      const r = await evaluate(() => window.db.run('SELECT * FROM fact_payments_raw QUALIFY ROW_NUMBER() OVER (PARTITION BY payment_id ORDER BY updated_at DESC) = 1'));
      truthy(r.error_he && /DuckDB/.test(r.error_he), r.error_he ?? 'no error');
    });
  } else {
    await test('duckdb: QUALIFY works and returns normalised types', async () => {
      const r = await evaluate(() => window.db.run(`SELECT payment_id, updated_at, CAST(net_payment_amount AS DECIMAL(10,2)) AS amt, CAST(updated_at AS DATE) AS d
        FROM fact_payments_raw QUALIFY ROW_NUMBER() OVER (PARTITION BY payment_id ORDER BY updated_at DESC) = 1 ORDER BY payment_id`));
      eq(r.error_he, null, r.error_raw ?? '');
      eq(r.rows.length, 6);
      eq(r.rows[0], ['P-1', '2026-12-02 10:00:00', 1200, '2026-12-02']);
    });
    await test('duckdb: MERGE INTO works', async () => {
      const r = await evaluate(() => window.db.run(`
        CREATE TABLE tgt(id INTEGER PRIMARY KEY, v INTEGER); INSERT INTO tgt VALUES (1, 10), (2, 20);
        CREATE TABLE src(id INTEGER, v INTEGER); INSERT INTO src VALUES (2, 99), (3, 30);
        MERGE INTO tgt USING src ON tgt.id = src.id WHEN MATCHED THEN UPDATE SET v = src.v WHEN NOT MATCHED THEN INSERT VALUES (src.id, src.v);
        SELECT * FROM tgt ORDER BY id`));
      eq(r.error_he, null, r.error_raw ?? '');
      eq(r.rows, [[1, 10], [2, 99], [3, 30]]);
    });
    await test('duckdb: PIVOT and ASOF JOIN parse', async () => {
      const r = await evaluate(() => window.db.run(`
        SELECT * FROM (SELECT agent_id, pay_period, net_payment_amount FROM fact_payments_raw) PIVOT (SUM(net_payment_amount) FOR pay_period IN ('2026-10', '2026-11')) ORDER BY agent_id`));
      eq(r.error_he, null, r.error_raw ?? '');
      const a = await evaluate(() => window.db.run(`
        SELECT p.payment_id, p.updated_at FROM fact_payments_raw p ASOF JOIN (SELECT TIMESTAMP '2026-12-02 10:03:00' AS t) x ON p.updated_at <= x.t ORDER BY 1 LIMIT 3`));
      eq(a.error_he, null, a.error_raw ?? '');
    });
  }
  await evaluate(() => window.db.dispose());
}

if (only.has('sqlite')) await sqlSuite('sqlite');
if (only.has('duckdb')) await sqlSuite('duckdb');

// ---------- Python ----------
if (only.has('python')) {
  console.log('\n[python]');
  const m = (measurements.python = {});
  await evaluate((base) => { window.py = window.atlas.createPythonEngine({ assetBase: base, source: 'self', timeoutMs: 4000 }); }, `${origin}/engines/`);
  await test('python: cold start', async () => {
    const t0 = Date.now();
    await evaluate(() => window.py.ready());
    m.coldStartMs = Date.now() - t0;
    m.version = await evaluate(() => window.py.version);
  });
  await test('python: print, result and stdout capture', async () => {
    const r = await evaluate(() => window.py.run('print("שלום")\nx = 6 * 7\nx'));
    eq(r.error_he, null, r.error_raw ?? '');
    eq([r.stdout, r.result], ['שלום', '42']);
  });
  await test('python: pandas on demand, DataFrame becomes a table', async () => {
    const t0 = Date.now();
    const r = await evaluate(() => window.py.run('import pandas as pd\ndf = pd.DataFrame({"agent": ["a", "b"], "n": [1, 2]})\ndf'));
    m.pandasFirstRunMs = Date.now() - t0;
    eq(r.error_he, null, r.error_raw ?? '');
    eq(r.table, { columns: ['agent', 'n'], rows: [['a', 1], ['b', 2]] });
  });
  await test('python: files are visible to the code', async () => {
    const r = await evaluate(() => window.py.run('import pandas as pd\nint(pd.read_csv("pay.csv").n.sum())', { files: { 'pay.csv': 'agent,n\na,5\nb,7\n' } }));
    eq(r.error_he, null, r.error_raw ?? '');
    eq(r.result, '12');
  });
  await test('python: arena run: prelude, learner function, epilogue, result as a table', async () => {
    const r = await evaluate(() => window.py.run('def sq(n):\n    return n * n\n', {
      prelude: 'CASES = [3, 4]',
      epilogue: 'result = [(n, sq(n)) for n in CASES]',
      capture: { variable: 'result', columns: ['n', 'sq'] },
    }));
    eq(r.error_he, null, r.error_raw ?? '');
    eq(r.table, { columns: ['n', 'sq'], rows: [[3, 9], [4, 16]] });
  });
  await test('python: arena run: list of dicts and a missing result', async () => {
    const a = await evaluate(() => window.py.run('result = [{"k": "a", "v": 1}, {"k": "b", "v": None}]', { capture: { variable: 'result', columns: ['k', 'v'] } }));
    eq(a.table, { columns: ['k', 'v'], rows: [['a', 1], ['b', null]] });
    const b = await evaluate(() => window.py.run('x = 1', { capture: { variable: 'result', columns: ['x'] } }));
    truthy(b.error_raw && /name 'result' is not defined/.test(b.error_raw), b.error_raw ?? 'no error');
  });
  await test('python: errors are explained in Hebrew, with the line', async () => {
    const r = await evaluate(() => window.py.run('a = 1\nprint(undefined_name)'));
    truthy(r.error_he && /undefined_name/.test(r.error_he) && /שורה 2/.test(r.error_he), r.error_he ?? 'no error');
  });
  await test('python: a runaway loop is stopped, and the engine recovers', async () => {
    const t0 = Date.now();
    const r = await evaluate(() => window.py.run('while True:\n    pass', { timeoutMs: 1500 }));
    m.timeoutKillMs = Date.now() - t0;
    truthy(r.error_he && /שניות/.test(r.error_he), r.error_he ?? 'no error');
    const t1 = Date.now();
    const again = await evaluate(() => window.py.run('1 + 1'));
    m.recoveryMs = Date.now() - t1;
    eq(again.result, '2', again.error_he ?? '');
  });
  await evaluate(() => window.py.dispose());
}

// ---------- Checker (pure logic, run in the page to prove the bundle works) ----------
if (only.has('checker')) {
  console.log('\n[checker]');
  await test('checker: order-only difference is called out', async () => {
    const v = await evaluate(() => window.atlas.check(
      { expected: { columns: ['a'], rows: [[1], [2]] }, compare: { mode: 'ordered' } },
      { columns: ['a'], rows: [[2], [1]] }));
    eq(v.kind, 'order');
  });
}

await page.close();
await browser.close();
server.close();

console.log('\nmeasurements:', JSON.stringify(measurements, null, 2));
if (cspViolations.length) {
  console.log('\nCSP / page errors seen:');
  for (const v of [...new Set(cspViolations)]) console.log(`  ${v}`);
}
await writeFile(path.join(dist, 'results.json'), JSON.stringify({ throttle, results, measurements, cspViolations }, null, 2));
const bad = failed + (cspViolations.length ? 1 : 0);
console.log(bad ? `\n${failed} test(s) failed, ${cspViolations.length} CSP/page error(s)` : '\nall engine checks passed');
process.exit(bad ? 1 : 0);
