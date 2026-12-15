import type { EngineProgress } from './types';

/**
 * Tiny request/response protocol between the page and an engine worker.
 *
 * Why not just `postMessage`: engines can hang (an endless loop in learner code, a
 * runaway query). The page must be able to kill the worker on a timeout and start a
 * fresh one. Cooperative interrupts need SharedArrayBuffer, which the artifact
 * sandbox does not have (no cross-origin isolation), so `terminate()` is the only
 * reliable stop.
 */

export interface WorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
}

export type WorkerRequest = { id: number; op: string; payload?: unknown };
export type WorkerResponse =
  | { id: number; ok: true; value: unknown }
  | { id: number; ok: false; error: string }
  | { id: number; progress: EngineProgress };

export class EngineTimeoutError extends Error {
  constructor(
    public readonly op: string,
    public readonly timeoutMs: number,
  ) {
    super(`engine call "${op}" exceeded ${timeoutMs} ms`);
    this.name = 'EngineTimeoutError';
  }
}

export class EngineCrashError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EngineCrashError';
  }
}

interface Pending {
  op: string;
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout> | null;
  timeoutMs: number;
  onProgress?: (p: EngineProgress) => void;
}

export interface CallOptions {
  /** The call is killed (worker terminated) if this long passes without a reply or progress. */
  timeoutMs?: number;
  onProgress?: (p: EngineProgress) => void;
}

export class WorkerRpc {
  private worker: WorkerLike | null = null;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  /** Incremented each time a fresh worker is spawned. Engines use it to know when state was lost. */
  generation = 0;

  constructor(
    private readonly spawn: () => WorkerLike,
    private readonly defaultTimeoutMs = 15_000,
  ) {}

  get alive(): boolean {
    return this.worker !== null;
  }

  call<T>(op: string, payload?: unknown, options: CallOptions = {}): Promise<T> {
    const worker = this.ensureWorker();
    const id = this.nextId++;
    const timeoutMs = options.timeoutMs ?? this.defaultTimeoutMs;
    return new Promise<T>((resolve, reject) => {
      const entry: Pending = {
        op,
        resolve: resolve as (v: unknown) => void,
        reject,
        timer: null,
        timeoutMs,
        ...(options.onProgress ? { onProgress: options.onProgress } : {}),
      };
      this.arm(id, entry);
      this.pending.set(id, entry);
      worker.postMessage({ id, op, payload } satisfies WorkerRequest);
    });
  }

  /** Kill the worker and fail every call in flight. A later call spawns a new worker. */
  terminate(reason: Error = new EngineCrashError('engine terminated')): void {
    const w = this.worker;
    this.worker = null;
    if (w) {
      w.onmessage = null;
      w.onerror = null;
      w.terminate();
    }
    const entries = [...this.pending.values()];
    this.pending.clear();
    for (const e of entries) {
      if (e.timer) clearTimeout(e.timer);
      e.reject(reason);
    }
  }

  private arm(id: number, entry: Pending): void {
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = setTimeout(() => {
      if (!this.pending.has(id)) return;
      this.terminate(new EngineTimeoutError(entry.op, entry.timeoutMs));
    }, entry.timeoutMs);
  }

  private ensureWorker(): WorkerLike {
    if (this.worker) return this.worker;
    const w = this.spawn();
    this.generation++;
    w.onmessage = (event) => this.handle(event.data as WorkerResponse);
    w.onerror = (event) => {
      this.terminate(new EngineCrashError(event.message ?? 'engine worker crashed'));
    };
    this.worker = w;
    return w;
  }

  private handle(msg: WorkerResponse): void {
    const entry = this.pending.get(msg.id);
    if (!entry) return;
    if ('progress' in msg) {
      // A download that keeps making progress is not hung.
      this.arm(msg.id, entry);
      entry.onProgress?.(msg.progress);
      return;
    }
    this.pending.delete(msg.id);
    if (entry.timer) clearTimeout(entry.timer);
    if (msg.ok) entry.resolve(msg.value);
    else entry.reject(new Error(msg.error));
  }
}
