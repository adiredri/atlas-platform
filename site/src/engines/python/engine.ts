import { resolveAssetBase, spawnWorker } from '../assets';
import { EngineTimeoutError, WorkerRpc, type WorkerLike } from '../rpc';
import type { EngineProgress, PythonResult, ResultSet } from '../types';
import { translatePythonError } from './errors-he';

/** Pinned Pyodide release. Must equal the `pyodide` devDependency (a unit test checks it). */
export const PYODIDE_VERSION = '314.0.8';
/** Production source of the interpreter and wheels; vercel.json allows exactly this path. */
export const PYODIDE_CDN = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

/**
 * In-browser Python (Pyodide, CPython compiled to WebAssembly) in a Web Worker.
 *
 * - Lazy: nothing downloads until `ready()` or the first `run()`. Call it only on Python pages.
 * - Source: the pinned jsDelivr path by default; `source: 'self'` uses `engines/pyodide/`
 *   (built with `prepare-assets --python-selfhost`) for offline development and tests.
 * - Packages load on demand: `import pandas` in the learner's code loads the wheel first.
 * - Time limit: there is no way to interrupt Python without SharedArrayBuffer, so a run
 *   that exceeds the timeout kills the worker. The next run pays the start-up cost again.
 */

export interface PythonEngineOptions {
  assetBase?: string;
  /** Where Pyodide's files come from. Default `cdn`. An explicit `pyodideBase` wins. */
  source?: 'cdn' | 'self';
  pyodideBase?: string;
  /** Per-run timeout. Default 10 s. */
  timeoutMs?: number;
  /** Cold-start timeout. Default 120 s. */
  initTimeoutMs?: number;
  onProgress?: (p: EngineProgress) => void;
  spawn?: () => WorkerLike;
}

export interface PythonRunOptions {
  /** Files placed in the working directory before the run: `{ 'payments.csv': '...' }`. */
  files?: Record<string, string | Uint8Array>;
  /** Packages to load even when the code does not import them. */
  packages?: string[];
  timeoutMs?: number;
  /** Arena problems: code run before / after the learner's code in the same namespace. */
  prelude?: string;
  epilogue?: string;
  /**
   * Turn the variable `variable` (usually `result`) into `table` after the run, with the rules in
   * workers/result_table.py. `columns` names the columns when the value cannot (a list of lists).
   */
  capture?: { variable: string; columns?: string[] };
}

export interface PythonRunResult extends PythonResult {
  /** Set when the last expression was a pandas DataFrame or Series. Ready for `check()`. */
  table: ResultSet | null;
}

interface RunReply {
  stdout: string;
  stderr: string;
  result: string | null;
  table: ResultSet | null;
  error: string | null;
  ms: number;
}

export class PythonEngine {
  private readonly rpc: WorkerRpc;
  private readonly timeoutMs: number;
  private readonly initTimeoutMs: number;
  private readonly onProgress: ((p: EngineProgress) => void) | undefined;
  private readonly indexURL: string;
  private initGen = -1;
  private chain: Promise<unknown> = Promise.resolve();
  /** Python version string, known after `ready()`. */
  version: string | null = null;

  constructor(options: PythonEngineOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.initTimeoutMs = options.initTimeoutMs ?? 120_000;
    this.onProgress = options.onProgress;
    const assetBase = options.spawn ? (options.assetBase ?? 'http://localhost/engines/') : resolveAssetBase(options.assetBase);
    this.indexURL =
      options.pyodideBase ?? (options.source === 'self' ? new URL('pyodide/', assetBase).href : PYODIDE_CDN);
    const spawn = options.spawn ?? (() => spawnWorker(assetBase, 'python.worker.js'));
    this.rpc = new WorkerRpc(spawn, this.timeoutMs);
  }

  /** Start Python without running anything (prefetch while the learner reads). */
  ready(): Promise<void> {
    return this.enqueue(() => this.ensureInit());
  }

  run(code: string, options: PythonRunOptions = {}): Promise<PythonRunResult> {
    return this.enqueue(async () => {
      const timeoutMs = options.timeoutMs ?? this.timeoutMs;
      try {
        await this.ensureInit();
        // Downloads get the long budget (and progress events keep it alive); the code itself gets the strict one.
        try {
          await this.rpc.call('prepare', { code: [options.prelude, code, options.epilogue].filter(Boolean).join('\n'), packages: options.packages ?? [] }, {
            timeoutMs: this.initTimeoutMs,
            ...(this.onProgress ? { onProgress: this.onProgress } : {}),
          });
        } catch (e) {
          if (e instanceof EngineTimeoutError) throw new Error('הורדת החבילות לקחה יותר מדי זמן', { cause: e });
          throw e;
        }
        const reply = await this.rpc.call<RunReply>(
          'run',
          {
            code,
            files: options.files ?? {},
            ...(options.prelude ? { prelude: options.prelude } : {}),
            ...(options.epilogue ? { epilogue: options.epilogue } : {}),
            ...(options.capture ? { capture: options.capture } : {}),
          },
          { timeoutMs },
        );
        return {
          stdout: reply.stdout,
          stderr: reply.stderr,
          result: reply.result,
          table: reply.table,
          error_he: reply.error ? translatePythonError(reply.error) : null,
          error_raw: reply.error,
          ms: reply.ms,
        };
      } catch (e) {
        if (e instanceof EngineTimeoutError) {
          return fail(
            `הקוד רץ יותר מ-${Math.round(timeoutMs / 1000)} שניות ונעצר. בדקו אם יש לולאה בלי תנאי עצירה. ההרצה הבאה תתחיל את Python מחדש.`,
            e.message,
            timeoutMs,
          );
        }
        const raw = e instanceof Error ? e.message : String(e);
        return fail(`מנוע ה-Python לא הצליח לעבוד: ${raw}`, raw, 0);
      }
    });
  }

  dispose(): void {
    this.rpc.terminate();
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.chain.then(fn, fn);
    this.chain = next.catch(() => undefined);
    return next;
  }

  private async ensureInit(): Promise<void> {
    if (this.rpc.alive && this.initGen === this.rpc.generation) return;
    const info = await this.rpc.call<{ version?: string }>('init', { indexURL: this.indexURL }, {
      timeoutMs: this.initTimeoutMs,
      ...(this.onProgress ? { onProgress: this.onProgress } : {}),
    });
    this.version = info.version ?? null;
    this.initGen = this.rpc.generation;
  }
}

function fail(error_he: string, error_raw: string, ms: number): PythonRunResult {
  return { stdout: '', stderr: '', result: null, table: null, error_he, error_raw, ms };
}

export function createPythonEngine(options?: PythonEngineOptions): PythonEngine {
  return new PythonEngine(options);
}

let shared: PythonEngine | null = null;

/** Run code on a shared, lazily created engine. For one-off calls; pages that care use `createPythonEngine`. */
export function runPython(
  code: string,
  files?: Record<string, string | Uint8Array>,
  options?: PythonRunOptions,
): Promise<PythonRunResult> {
  shared ??= new PythonEngine();
  return shared.run(code, { ...options, ...(files ? { files } : {}) });
}
