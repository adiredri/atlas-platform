import { describe, expect, it, vi } from 'vitest';
import { EngineCrashError, EngineTimeoutError, WorkerRpc, type WorkerLike } from './rpc';

class FakeWorker implements WorkerLike {
  onmessage: WorkerLike['onmessage'] = null;
  onerror: WorkerLike['onerror'] = null;
  terminated = false;
  sent: { id: number; op: string; payload?: unknown }[] = [];
  constructor(private readonly handler: (w: FakeWorker, m: { id: number; op: string; payload?: unknown }) => void) {}
  postMessage(m: unknown): void {
    const msg = m as { id: number; op: string; payload?: unknown };
    this.sent.push(msg);
    queueMicrotask(() => this.handler(this, msg));
  }
  terminate(): void {
    this.terminated = true;
  }
  reply(id: number, value: unknown): void {
    this.onmessage?.({ data: { id, ok: true, value } });
  }
}

const echo = (w: FakeWorker, m: { id: number; payload?: unknown }) => w.reply(m.id, m.payload);
const silent = () => undefined;

describe('WorkerRpc', () => {
  it('resolves replies by id and spawns lazily', async () => {
    const spawn = vi.fn(() => new FakeWorker(echo));
    const rpc = new WorkerRpc(spawn);
    expect(spawn).not.toHaveBeenCalled();
    expect(await rpc.call('x', 42)).toBe(42);
    expect(spawn).toHaveBeenCalledTimes(1);
    expect(rpc.generation).toBe(1);
  });

  it('rejects with the worker error message', async () => {
    const rpc = new WorkerRpc(() => new FakeWorker((w, m) => w.onmessage?.({ data: { id: m.id, ok: false, error: 'boom' } })));
    await expect(rpc.call('x')).rejects.toThrow('boom');
  });

  it('kills the worker on timeout and respawns on the next call', async () => {
    vi.useFakeTimers();
    const workers: FakeWorker[] = [];
    let first = true;
    const rpc = new WorkerRpc(() => {
      const hang = first;
      first = false;
      const w = new FakeWorker(hang ? silent : echo);
      workers.push(w);
      return w;
    });
    const pending = rpc.call('slow', null, { timeoutMs: 1000 });
    const assertion = expect(pending).rejects.toBeInstanceOf(EngineTimeoutError);
    await vi.advanceTimersByTimeAsync(1001);
    await assertion;
    expect(workers[0]?.terminated).toBe(true);
    expect(rpc.alive).toBe(false);
    vi.useRealTimers();
    expect(await rpc.call('x', 'again')).toBe('again');
    expect(rpc.generation).toBe(2);
  });

  it('progress messages keep a long download alive', async () => {
    vi.useFakeTimers();
    let worker!: FakeWorker;
    const rpc = new WorkerRpc(() => (worker = new FakeWorker(silent)));
    const seen: unknown[] = [];
    const p = rpc.call('init', null, { timeoutMs: 1000, onProgress: (x) => seen.push(x) });
    await vi.advanceTimersByTimeAsync(0);
    const id = worker.sent[0]?.id as number;
    for (let i = 0; i < 5; i++) {
      await vi.advanceTimersByTimeAsync(800);
      worker.onmessage?.({ data: { id, progress: { phase: 'download', loaded: i } } });
    }
    worker.reply(id, 'done');
    await expect(p).resolves.toBe('done');
    expect(seen).toHaveLength(5);
    vi.useRealTimers();
  });

  it('a crashing worker fails every call in flight', async () => {
    let worker!: FakeWorker;
    const rpc = new WorkerRpc(() => (worker = new FakeWorker(silent)));
    const a = rpc.call('a');
    const b = rpc.call('b');
    await Promise.resolve();
    worker.onerror?.({ message: 'wasm trap' });
    await expect(a).rejects.toBeInstanceOf(EngineCrashError);
    await expect(b).rejects.toBeInstanceOf(EngineCrashError);
  });
});
