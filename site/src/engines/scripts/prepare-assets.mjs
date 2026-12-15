#!/usr/bin/env node
// Build the engines' static assets into site/public/engines/ (or --out DIR).
//
// What it produces:
//   sqlite.worker.js, duckdb.worker.js, python.worker.js   bundled workers
//   sql-wasm-browser.wasm                                  sql.js (SQLite) wasm, ~0.7 MB
//   duckdb-eh.wasm                                         DuckDB wasm, ~33 MiB raw
//   pyodide/   (only with --python-selfhost)               Pyodide core + trimmed lock + wheels
//   manifest.json                                          sizes and versions
//
// Production loads Pyodide from the pinned jsDelivr path (see PYODIDE_CDN in engine code), so the
// default build skips it. `--python-selfhost` is for offline development and the e2e tests.
// Wheels are not in the npm package: they come from PYODIDE_WHEEL_CACHE / --wheel-cache when
// present, otherwise from the Pyodide CDN at build time, and are verified against the lock file.
//
// Usage: node scripts/prepare-assets.mjs [--out DIR] [--python-selfhost] [--wheel-cache DIR] [--skip duckdb,python]

import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..'); // site/src/engines
const require = createRequire(path.join(root, 'package.json'));

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const out = path.resolve(arg('out', path.join(root, '..', '..', 'public', 'engines')));
const wheelCache = arg('wheel-cache', process.env.PYODIDE_WHEEL_CACHE);
const skip = new Set((arg('skip', '') || '').split(',').filter(Boolean));

const config = JSON.parse(await readFile(path.join(here, 'assets.config.json'), 'utf8'));

/** The package's `exports` map hides package.json, so go through a file it does export. */
const duckdbDist = () => path.dirname(require.resolve('@duckdb/duckdb-wasm/dist/duckdb-eh.wasm'));
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));

const manifest = { generated: new Date().toISOString(), files: {}, versions: {} };

const log = (m) => console.log(`[engines] ${m}`);
const sha256 = (file) =>
  new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(file)
      .on('data', (d) => h.update(d))
      .on('end', () => resolve(h.digest('hex')))
      .on('error', reject);
  });

async function record(file, extra = {}) {
  const s = await stat(path.join(out, file));
  manifest.files[file] = { bytes: s.size, ...extra };
}

async function bundleWorkers() {
  const entries = ['sqlite', 'duckdb', 'python'].filter((n) => !skip.has(n));
  for (const name of entries) {
    await build({
      entryPoints: [path.join(root, 'workers', `${name}.worker.mjs`)],
      outfile: path.join(out, `${name}.worker.js`),
      bundle: true,
      format: 'iife',
      platform: 'browser',
      target: 'es2022',
      minify: true,
      legalComments: 'none',
      // workers/result_table.py is bundled as text (the Python worker runs it in Pyodide)
      loader: { '.py': 'text' },
      logLevel: 'warning',
      absWorkingDir: root,
      alias: {
        'duckdb-wasm-browser-blocking': path.join(duckdbDist(), 'duckdb-browser-blocking.mjs'),
      },
      // sql.js and duckdb-wasm carry Node-only branches behind runtime checks.
      external: ['fs', 'path', 'crypto', 'os', 'worker_threads', 'node:*'],
    });
    await record(`${name}.worker.js`);
  }
}

async function copySqlite() {
  const dist = path.dirname(require.resolve('sql.js/dist/sql-wasm-browser.js'));
  await copyFile(path.join(dist, 'sql-wasm-browser.wasm'), path.join(out, 'sql-wasm-browser.wasm'));
  await record('sql-wasm-browser.wasm');
  manifest.versions.sqlJs = (await readJson(path.join(dist, '..', 'package.json'))).version;
}

async function copyDuckdb() {
  const dist = duckdbDist();
  await copyFile(path.join(dist, 'duckdb-eh.wasm'), path.join(out, 'duckdb-eh.wasm'));
  await record('duckdb-eh.wasm');
  manifest.versions.duckdbWasm = (await readJson(path.join(dist, '..', 'package.json'))).version;
}

async function download(url, dest) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download ${url}: HTTP ${res.status}`);
  await writeFile(dest, Buffer.from(await res.arrayBuffer()));
}

function closure(lock, names) {
  const seen = new Set();
  const visit = (n) => {
    const key = Object.keys(lock.packages).find((k) => k.toLowerCase() === n.toLowerCase());
    if (!key) throw new Error(`package ${n} is not in pyodide-lock.json`);
    if (seen.has(key)) return;
    seen.add(key);
    for (const d of lock.packages[key].depends ?? []) visit(d);
  };
  names.forEach(visit);
  return [...seen];
}

async function copyPyodide() {
  const pyDir = path.dirname(require.resolve('pyodide/pyodide.js'));
  const version = (await readJson(path.join(pyDir, 'package.json'))).version;
  const dest = path.join(out, 'pyodide');
  await mkdir(dest, { recursive: true });
  for (const f of ['pyodide.js', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip']) {
    await copyFile(path.join(pyDir, f), path.join(dest, f));
    await record(`pyodide/${f}`);
  }
  const lock = JSON.parse(await readFile(path.join(pyDir, 'pyodide-lock.json'), 'utf8'));
  const wanted = closure(lock, config.python.packages);
  const packages = {};
  for (const name of wanted) {
    const p = lock.packages[name];
    const file = p.file_name;
    const target = path.join(dest, file);
    const cached = wheelCache ? path.join(wheelCache, file) : null;
    try {
      if (cached) await copyFile(cached, target);
      else throw new Error('no cache');
    } catch {
      const url = `${config.python.cdn.replace('{version}', version)}${file}`;
      log(`downloading ${file}`);
      await download(url, target);
    }
    const digest = await sha256(target);
    if (digest !== p.sha256) throw new Error(`${file}: sha256 mismatch (got ${digest}, lock says ${p.sha256})`);
    await record(`pyodide/${file}`);
    packages[name] = { ...p, depends: (p.depends ?? []).filter((d) => wanted.some((w) => w.toLowerCase() === d.toLowerCase())) };
  }
  await writeFile(path.join(dest, 'pyodide-lock.json'), JSON.stringify({ info: lock.info, packages }));
  await record('pyodide/pyodide-lock.json');
  manifest.versions.pyodide = version;
  manifest.versions.python = lock.info.python;
  manifest.python = { packages: wanted };
}

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
// Keep generated files out of git without touching anyone else's .gitignore.
await writeFile(path.join(out, '.gitignore'), '*\n!.gitignore\n');

await bundleWorkers();
if (!skip.has('sqlite')) await copySqlite();
if (!skip.has('duckdb')) await copyDuckdb();
if (!skip.has('python') && args.includes('--python-selfhost')) await copyPyodide();

manifest.totalBytes = Object.values(manifest.files).reduce((a, f) => a + f.bytes, 0);
await writeFile(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
log(`wrote ${Object.keys(manifest.files).length} files, ${(manifest.totalBytes / 1048576).toFixed(1)} MiB, to ${out}`);
const biggest = Object.entries(manifest.files).sort((a, b) => b[1].bytes - a[1].bytes)[0];
log(`largest file: ${biggest[0]} (${(biggest[1].bytes / 1048576).toFixed(2)} MiB)`);
