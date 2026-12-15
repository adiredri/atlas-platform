# Engines

In-browser SQL (SQLite via sql.js, DuckDB-wasm) and Python (Pyodide) with a Hebrew-aware answer checker.
Design, measurements and the required CSP are in `docs/adr/0015-course-runtime.md`.

```ts
import { createSqlEngine, createPythonEngine, check } from 'src/engines';

const db = createSqlEngine({ kind: 'duckdb', onProgress: (p) => setProgress(p) });
await db.load('payments_raw');                 // fetches content/datasets/payments_raw.json
const res = await db.run('SELECT 1 AS x');     // never throws: read res.error_he
const verdict = check(problem.check, res);     // { ok, kind, message_he }

const py = createPythonEngine();               // nothing downloads until ready() or run()
const out = await py.run('import pandas as pd\npd.DataFrame({"a": [1]})');   // out.table is checker-ready
```

Development
- `npm ci` here, then `npm test` (unit), `npm run typecheck`, `npm run test:e2e` (real Chromium, strict CSP).
- `npm run prepare-assets` builds `site/public/engines/` (workers + wasm). Add `-- --python-selfhost` to also copy
  Pyodide for offline work. Wheels come from the Pyodide CDN at build time, or from `PYODIDE_WHEEL_CACHE`.
- Workers (`workers/*.mjs`) are plain JS bundled by esbuild into static files; the page-side API is TypeScript
  with no runtime dependencies.
