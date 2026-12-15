# 0015. Course runtime: in-browser SQL and Python, and the tutor function

- **Status:** Accepted
- **Date:** 2026-12-15

## Context
The Data Atlas course site (`site/`, hosted on Vercel) lets learners run SQL and Python on project-shaped
data, check their answers, and ask an AI tutor. This ADR records how that runs and what was measured.

Forces: the site is static (no database server to run learner SQL against), it is used on phones, a
learner's runaway query must never freeze the page, and the tutor costs money per question.

An early plan hosted the site as a claude.ai artifact. Probing the real artifact sandbox showed that
its CSP only allows `fetch` to the artifact's own files (`connect-src 'self' blob:` plus Google Fonts),
which would have forced Pyodide's CDN to be self-hosted, and that there is no `SharedArrayBuffer`.
Hosting then moved to Vercel (plan v2). The decisions below hold on both, except where marked.

## Options considered
**SQL engine**
1. **DuckDB-wasm only.** Closest to the course's Spark SQL: `QUALIFY`, `MERGE`, `PIVOT`, `ASOF JOIN`.
   But the EH wasm is 32.7 MiB raw (7.7 MB gzipped) and takes ~0.8 s to start on a desktop.
2. **sql.js (SQLite) only.** 0.7 MB, starts in ~35 ms. No `QUALIFY`, `MERGE`, `PIVOT`, `ASOF JOIN`.
3. **Both behind one API** (chosen). Lessons and problems say which dialect they need.

**Python engine**: Pyodide (CPython on wasm) in a Web Worker. No real alternative runs numpy/pandas in a browser.

**Stopping runaway code**: cooperative interrupts need `SharedArrayBuffer`, which needs cross-origin
isolation headers that would also break Google Fonts and the Pyodide CDN. Chosen: run every engine in a
worker, and `terminate()` the worker on a timeout.

**Tutor**: (a) call Anthropic from the browser: leaks the key, rejected. (b) A Vercel function that holds the
key (chosen).

## Decision
### SQL
- `createSqlEngine({ kind: 'sqlite' | 'duckdb' })`, one database per worker. Default `sqlite`; a lesson or
  problem declares `engine: duckdb` when it needs `QUALIFY`/`MERGE`/`PIVOT`/`ASOF`/list types. DuckDB is
  lazy-loaded, with progress events, only on those pages.
- Same behaviour on both: `run(sql)` never throws for a learner mistake, it resolves
  `{ columns, rows, error_he, error_raw, ms, truncated, rowCount }`. Multi-statement scripts return the last
  result. Default row cap 500, query timeout 8 s.
- On a timeout the worker is killed; the next call starts a new one and reloads the last dataset itself.
- Datasets are plain JSON (`content/datasets/<name>.json`: tables, typed columns, rows, optional
  `setup_sql`) turned into `CREATE`/`INSERT` text, so one file loads into both engines.
- DuckDB: the "blocking" API inside our own worker (no nested worker), single threaded (`eh` bundle; the
  threaded `coi` bundle needs cross-origin isolation). One wasm file, compiled with streaming.
- 57 translated error rules (SQLite and DuckDB) turn engine messages into short Hebrew. A syntax error next
  to `QUALIFY`/`MERGE`/`PIVOT`/`ASOF JOIN` on SQLite says "this dialect lacks it, use DuckDB".

### Python
- `createPythonEngine()`; `run(code, { files })` resolves `{ stdout, stderr, result, table, error_he, ... }`.
  `table` is filled when the last expression is a pandas DataFrame or Series, so it feeds the checker.
- Pyodide is pinned (`314.0.8`, Python 3.14) and loaded from `cdn.jsdelivr.net/pyodide/v314.0.8/full/`,
  lazily, only on Python pages. `source: 'self'` loads a self-hosted copy (`prepare-assets --python-selfhost`)
  for offline development and CI. A unit test fails if the pinned version and the npm dependency drift.
- `import numpy` / `import pandas` in learner code loads the wheels first (`loadPackagesFromImports`).
- Time limit as above: a stuck loop costs the learner a Python restart (~1.3 s).
- PySpark cannot run in a browser; Python lessons show the pandas equivalent beside it.

### Checker
`check(spec, result)` returns `{ ok, kind, message_he }`. Modes: `ordered`, `unordered` (multiset),
`tolerance` (unordered, 0.01); optional `ignore_column_names`, `ignore_column_order`. A problem lists
`diagnostics: [{ when, message_he }]` for known wrong answers; `when` is a declarative predicate
(`column_count`, `columns_missing`, `row_count`, `cell`, `contains_row`, `missing_row`, `order_only`,
`has_nulls`, `duplicate_rows`, `all`, `any`) so it lives in YAML and a schema can validate it. First match
wins, then generic feedback (columns, row count, order, values). Feedback never reveals expected cell values.

### Tutor ("המורה")
- `site/api/tutor.ts` (Vercel function) -> `src/platform/tutor/server.ts`. `GET` returns 200 when
  `ANTHROPIC_API_KEY` is set, else 503, and the UI hides the tutor. `POST` streams events
  (`delta`, `done`, `error`).
- Order of checks: key present -> Supabase session (`GET /auth/v1/user` with the bearer token, so any JWT
  signing mode works) -> rate limit -> body validation -> model call. Nothing is sent to the model before all pass.
- The system prompt is built on the server; the client sends only `mode`, `context`, `question`, `history`.
  Context is fenced in tags and our tag names are stripped from untrusted text. Sizes are clamped.
- The model never gets the reference solution from the client path. `allowSolution` is set only when the
  learner presses "show answer"; otherwise the prompt tells the model to offer the next hint.
- Model `claude-sonnet-5-5` (override `TUTOR_MODEL`), `max_tokens` 900, streaming.
- Rate limit: 30 per user per UTC day (`TUTOR_DAILY_LIMIT`) plus 5 per minute, **in memory per function
  instance**. That is a soft limit (instances do not share memory). The hard cap is the monthly spend limit
  set in the Anthropic console. A durable limiter can implement the same `RateLimiter` interface on Supabase.

## Measurements
Headless Chromium 1243 (mobile viewport 390x844), local server, **no network throttle**, desktop CPU
(CDP CPU throttling does not reach workers, so no phone numbers yet; see "Open"). Pages served with the CSP below.

| Engine | Version | Download (raw / gzip) | Cold start | Dataset load | Simple query | Kill + recover |
|---|---|---|---|---|---|---|
| SQLite (sql.js) | 3.54.1 | 0.69 MB / 0.34 MB (+0.06 MB worker) | 35 ms | 11 ms | 3 ms | 28 ms |
| DuckDB-wasm | v1.4.3 | 34.2 MB / 7.7 MB (+1.4 MB worker, 0.3 gz) | 0.8 s | 150 ms | 30 ms | 0.75 s |
| Pyodide + Python | 314.0.8 | 9.6 MB wasm / 3.6 MB gz, + stdlib 2.5 MB | 1.6 s | - | 12 ms | 1.25 s |
| + numpy and pandas | 2.4.6 / 3.0.2 | 7.2 MB wheels (+0.8 MB deps), already compressed | first `import pandas`: 3.1 s | | | |

Python with pandas is about 21 MB raw and 15 to 17 MB on the wire on first use; DuckDB about 8 MB.
On a 10 Mbit/s connection that is roughly 6 s and 14 s of download before the CPU numbers above.
Capabilities verified in the browser: window functions, CTEs, `FILTER`, multi-statement scripts, row cap,
timeout and recovery on both engines; `QUALIFY`, `MERGE INTO`, `PIVOT`, `ASOF JOIN`, decimal and date
normalisation on DuckDB; DataFrame to table, file mounting and Hebrew traceback translation on Python.

## Consequences
- **Required headers** (WS-A, `vercel.json`): `script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net/pyodide/`;
  `worker-src 'self'`; `connect-src 'self' https://cdn.jsdelivr.net/pyodide/` plus the Supabase URL. Verified:
  without `'wasm-unsafe-eval'` every engine fails to compile. No `blob:` and no `'unsafe-eval'` is needed.
  Serve `.wasm` as `application/wasm`. Engine files have no hash in their names, so give `/engines/*` a short
  cache or revalidation header.
- **Build** (WS-A): before `vite build`, run `npm --prefix src/engines ci && node src/engines/scripts/prepare-assets.mjs`.
  It writes `public/engines/` (workers, wasm), which is git-ignored. The engines have no runtime npm dependency;
  their build tools live in `site/src/engines/package.json`.
- **DuckDB file size**: 34.2 MB is above the 32 MiB per-file limit of artifacts but fine as a Vercel static file;
  the first deploy confirms it (see Open). If a platform refuses it, the build can split the file into parts.
- The first DuckDB fetch reads the file twice (progress, then streaming compile); the second read comes from the
  HTTP cache or revalidates with a 304.
- A course that needs both dialects must say which one each problem uses. WS-B's validator should run
  `engine: sqlite` solutions on SQLite and `engine: duckdb` ones on DuckDB, or the browser and CI can disagree.
- Supabase auth is verified by a network call per tutor question (cheap next to a model call).

## Open (to close on the first Vercel preview, `/lab/engines`)
1. Phone numbers: cold start and memory of DuckDB and Pyodide on a real mid-range phone.
2. Whether Vercel accepts and compresses the 34 MB wasm as served.
3. The CDN path for Pyodide under the final CSP (verified here only with the self-hosted copy).
4. Replace the in-memory rate limiter with a durable one if usage grows.
