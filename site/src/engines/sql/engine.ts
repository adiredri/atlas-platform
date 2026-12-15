import { resolveAssetBase, spawnWorker } from '../assets';
import { EngineTimeoutError, WorkerRpc, type WorkerLike } from '../rpc';
import type { Cell, DatasetSpec, EngineProgress, SqlEngineKind, SqlResult } from '../types';
import { buildLoadStatements, loadDataset, type DatasetFetchOptions } from './dataset';
import { translateSqlError } from './errors-he';

/**
 * In-browser SQL. One instance = one database inside one worker.
 *
 * Two engines behind the same API:
 * - `sqlite`  (sql.js, ~0.7 MB): starts in well under a second. Window functions,
 *   CTEs, upserts. No QUALIFY, MERGE, PIVOT, ASOF JOIN.
 * - `duckdb`  (duckdb-wasm, ~34 MB, shipped in chunks): the dialect closest to the
 *   course's Spark SQL: QUALIFY, MERGE, PIVOT, ASOF JOIN, list/struct types.
 *
 * Learner mistakes never throw: `run` resolves with `error_he` set. A query that
 * runs past the timeout kills the worker; the next call starts a fresh one and
 * reloads the dataset automatically.
 */

export interface SqlEngineOptions {
  kind: SqlEngineKind;
  /** Absolute URL of the assets directory. Default: `engines/` next to the page. */
  assetBase?: string;
  /** Per-query timeout. Default 8 s. */
  timeoutMs?: number;
  /** Cold-start timeout, extended by every progress message. Default 60 s. */
  initTimeoutMs?: number;
  onProgress?: (p: EngineProgress) => void;
  /** Where datasets are fetched from. */
  dataset?: DatasetFetchOptions;
  /** Test hook: supply a fake worker. */
  spawn?: () => WorkerLike;
}

export interface RunOptions {
  /** Rows kept in the result. Default 500. */
  maxRows?: number;
  timeoutMs?: number;
}

interface ExecReply {
  columns: string[];
  rows: Cell[][];
  rowCount: number;
  truncated: boolean;
  ms: number;
  error?: string;
}

const WORKER_FILE: Record<SqlEngineKind, string> = {
  sqlite: 'sqlite.worker.js',
  duckdb: 'duckdb.worker.js',
};

export class SqlEngine {
  readonly kind: SqlEngineKind;
  private readonly rpc: WorkerRpc;
  private readonly timeoutMs: number;
  private readonly initTimeoutMs: number;
  private readonly onProgress: ((p: EngineProgress) => void) | undefined;
  private readonly datasetOptions: DatasetFetchOptions;
  private dataset: DatasetSpec | null = null;
  private initGen = -1;
  private loadGen = -1;
  private chain: Promise<unknown> = Promise.resolve();
  /** Engine version string (for example `3.50.4` or `v1.4.2`), known after `ready()`. */
  version: string | null = null;

  constructor(options: SqlEngineOptions) {
    this.kind = options.kind;
    this.timeoutMs = options.timeoutMs ?? 8_000;
    this.initTimeoutMs = options.initTimeoutMs ?? 60_000;
    this.onProgress = options.onProgress;
    this.datasetOptions = options.dataset ?? {};
    const spawn =
      options.spawn ??
      (() => spawnWorker(resolveAssetBase(options.assetBase), WORKER_FILE[options.kind]));
    this.rpc = new WorkerRpc(spawn, this.timeoutMs);
  }

  /** Download and start the engine, without running anything. Safe to call early (prefetch). */
  ready(): Promise<void> {
    return this.enqueue(() => this.ensureInit());
  }

  /** Replace the database with a dataset, given by name (fetched) or as a spec. */
  load(dataset: DatasetSpec | string): Promise<void> {
    return this.enqueue(async () => {
      this.dataset =
        typeof dataset === 'string' ? await loadDataset(dataset, this.datasetOptions) : dataset;
      await this.ensureInit();
      await this.loadCurrent();
    });
  }

  /** Throw away the learner's changes and rebuild the dataset. */
  reset(): Promise<void> {
    return this.enqueue(async () => {
      await this.ensureInit();
      await this.loadCurrent();
    });
  }

  run(sql: string, options: RunOptions = {}): Promise<SqlResult> {
    return this.enqueue(async () => {
      const timeoutMs = options.timeoutMs ?? this.timeoutMs;
      try {
        await this.ensureInit();
        await this.ensureLoaded();
        const reply = await this.rpc.call<ExecReply>(
          'exec',
          { sql, maxRows: options.maxRows ?? 500 },
          { timeoutMs },
        );
        if (reply.error !== undefined) {
          return failure(translateSqlError(reply.error, this.kind, sql), reply.error, reply.ms);
        }
        return {
          columns: reply.columns,
          rows: reply.rows,
          error_he: null,
          error_raw: null,
          ms: reply.ms,
          truncated: reply.truncated,
          rowCount: reply.rowCount,
        };
      } catch (e) {
        if (e instanceof EngineTimeoutError) {
          return failure(
            `השאילתה רצה יותר מ-${Math.round(timeoutMs / 1000)} שניות ונעצרה. בדקו אם חסר תנאי JOIN (מכפלה קרטזית), או שיש רקורסיה בלי תנאי עצירה.`,
            e.message,
            timeoutMs,
          );
        }
        const raw = e instanceof Error ? e.message : String(e);
        return failure(`מנוע ה-SQL לא הצליח לעבוד: ${raw}`, raw, 0);
      }
    });
  }

  dispose(): void {
    this.rpc.terminate();
    this.dataset = null;
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.chain.then(fn, fn);
    this.chain = next.catch(() => undefined);
    return next;
  }

  private async ensureInit(): Promise<void> {
    if (this.rpc.alive && this.initGen === this.rpc.generation) return;
    const info = await this.rpc.call<{ version?: string }>('init', { kind: this.kind }, {
      timeoutMs: this.initTimeoutMs,
      ...(this.onProgress ? { onProgress: this.onProgress } : {}),
    });
    this.version = info.version ?? null;
    this.initGen = this.rpc.generation;
    this.loadGen = -1;
  }

  private async ensureLoaded(): Promise<void> {
    if (this.dataset && this.loadGen !== this.rpc.generation) await this.loadCurrent();
  }

  private async loadCurrent(): Promise<void> {
    if (!this.dataset) return;
    this.onProgress?.({ phase: 'dataset', label: this.dataset.name });
    await this.rpc.call('load', { statements: buildLoadStatements(this.dataset, this.kind) }, {
      timeoutMs: this.initTimeoutMs,
    });
    this.loadGen = this.rpc.generation;
  }
}

function failure(error_he: string, error_raw: string, ms: number): SqlResult {
  return { columns: [], rows: [], error_he, error_raw, ms, truncated: false, rowCount: 0 };
}

/** Run SQL on an engine. The module-level form of `engine.run`, for call sites that read better that way. */
export function runSql(db: SqlEngine, sql: string, options?: RunOptions): Promise<SqlResult> {
  return db.run(sql, options);
}

export function createSqlEngine(options: SqlEngineOptions): SqlEngine {
  return new SqlEngine(options);
}
