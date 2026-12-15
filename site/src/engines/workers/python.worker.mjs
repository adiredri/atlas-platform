// Python engine (Pyodide) in a worker. Entry: bundled to engines/python.worker.js.
//
// Pyodide's files come from `indexURL`: the pinned jsDelivr path in production (the CSP in
// vercel.json allows exactly that), or engines/pyodide/ when the build self-hosts them
// (offline development, tests).
import { serve, workerBase } from './common.mjs';
import RESULT_TABLE_PY from './result_table.py';

/** @type {any} */
let py = null;
/** Files written for the previous run, removed before the next one. */
let writtenFiles = [];
/** Output collectors for the current run. */
let out = [];
let err = [];

const HELPERS = `
import json, sys

def __atlas_table(x):
    """If x is a pandas DataFrame or Series, return {columns, rows} as JSON text, else None."""
    pd = sys.modules.get("pandas")
    if pd is None:
        return None
    if isinstance(x, pd.Series):
        x = x.to_frame(name=str(x.name) if x.name is not None else "value").reset_index()
    if isinstance(x, pd.DataFrame):
        return json.dumps({
            "columns": [str(c) for c in x.columns],
            "rows": json.loads(x.to_json(orient="values", date_format="iso")),
        })
    return None
`;

function safeName(name) {
  if (!/^[\w][\w .-]*(\/[\w][\w .-]*)*$/.test(name) || name.includes('..')) {
    throw new Error(`invalid file name: ${name}`);
  }
  return name;
}

function writeFiles(files) {
  for (const f of writtenFiles) {
    try {
      py.FS.unlink(f);
    } catch {
      /* already gone */
    }
  }
  writtenFiles = [];
  for (const [name, content] of Object.entries(files ?? {})) {
    const rel = safeName(name);
    const parts = rel.split('/');
    let dir = '/home/pyodide';
    for (const p of parts.slice(0, -1)) {
      dir += `/${p}`;
      try {
        py.FS.mkdir(dir);
      } catch {
        /* exists */
      }
    }
    py.FS.writeFile(`/home/pyodide/${rel}`, content);
    writtenFiles.push(`/home/pyodide/${rel}`);
  }
}

serve({
  async init({ indexURL }, progress) {
    if (py) return { engine: 'python', version: py.version };
    const base = indexURL ?? `${workerBase()}pyodide/`;
    progress({ phase: 'download', label: 'Pyodide' });
    importScripts(`${base}pyodide.js`);
    progress({ phase: 'init', label: 'Pyodide' });
    // eslint-disable-next-line no-undef
    py = await loadPyodide({
      indexURL: base,
      stdout: (s) => out.push(s),
      stderr: (s) => err.push(s),
    });
    py.runPython(HELPERS);
    py.runPython(RESULT_TABLE_PY);
    return { engine: 'python', version: py.version };
  },

  /** Load the wheels the code needs. Separate from `run` so the page can give downloads a long
   *  budget and the code itself a strict one. */
  async prepare({ code, packages }, progress) {
    if (packages?.length) {
      progress({ phase: 'packages', label: packages.join(', ') });
      await py.loadPackage(packages);
    }
    // Detect `import pandas` etc. and load the wheels listed in the lock file.
    progress({ phase: 'packages', label: 'imports' });
    await py.loadPackagesFromImports(code);
    return { ok: true };
  },

  /**
   * `prelude` and `epilogue` run in the same namespace around the learner's code (arena problems: the prelude
   * defines the input, the epilogue calls what the learner wrote and sets `result`). `capture` then turns the
   * variable `result` into a table with workers/result_table.py, the same code the content CI runs.
   */
  async run({ code, files, prelude, epilogue, capture }) {
    const t0 = performance.now();
    out = [];
    err = [];
    try {
      writeFiles(files);
      const globals = py.globals.get('dict')();
      globals.set('__name__', '__main__');
      let result = null;
      let table = null;
      try {
        if (prelude) await py.runPythonAsync(prelude, { globals });
        const value = await py.runPythonAsync(code, { globals });
        if (epilogue) await py.runPythonAsync(epilogue, { globals });
        if (capture) {
          if (!globals.has(capture.variable)) {
            throw new Error(`NameError: name '${capture.variable}' is not defined`);
          }
          const holder = globals.get(capture.variable);
          const json = py.globals.get('atlas_result_table')(holder, JSON.stringify(capture.columns ?? []));
          if (holder && typeof holder === 'object' && typeof holder.destroy === 'function') holder.destroy();
          table = JSON.parse(String(json));
        } else if (value !== undefined && value !== null) {
          const tbl = py.globals.get('__atlas_table')(value);
          if (tbl) table = JSON.parse(String(tbl));
          result = String(py.globals.get('repr')(value));
          if (typeof value === 'object' && typeof value.destroy === 'function') value.destroy();
        }
      } finally {
        globals.destroy();
      }
      return { stdout: out.join('\n'), stderr: err.join('\n'), result, table, error: null, ms: performance.now() - t0 };
    } catch (e) {
      return {
        stdout: out.join('\n'),
        stderr: err.join('\n'),
        result: null,
        table: null,
        error: e instanceof Error ? e.message : String(e),
        ms: performance.now() - t0,
      };
    }
  },
});
