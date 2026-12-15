import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { WorkerLike } from '../rpc';
import { PYODIDE_CDN, PYODIDE_VERSION, PythonEngine } from './engine';

describe('PythonEngine', () => {
  it('pins the Pyodide version that the build installs', () => {
    const pkg = JSON.parse(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../package.json'), 'utf8')) as { devDependencies: Record<string, string> };
    expect(pkg.devDependencies.pyodide).toBe(PYODIDE_VERSION);
    expect(PYODIDE_CDN).toBe(`https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`);
  });

  it('sends the CDN (or self-hosted) base to the worker and translates errors', async () => {
    const sent: unknown[] = [];
    const mk = (): WorkerLike => {
      const w: WorkerLike = {
        onmessage: null,
        onerror: null,
        terminate: () => undefined,
        postMessage: (m) => {
          const { id, op, payload } = m as { id: number; op: string; payload: unknown };
          sent.push({ op, payload });
          const value = op === 'run' ? { stdout: '', stderr: '', result: null, table: null, error: 'NameError: name \'q\' is not defined', ms: 1 } : { ok: true };
          queueMicrotask(() => w.onmessage?.({ data: { id, ok: true, value } }));
        },
      };
      return w;
    };
    const cdn = new PythonEngine({ spawn: mk });
    const r = await cdn.run('q');
    expect(r.error_he).toMatch(/"q"/);
    expect(sent[0]).toEqual({ op: 'init', payload: { indexURL: PYODIDE_CDN } });
    sent.length = 0;
    const self = new PythonEngine({ spawn: mk, source: 'self', assetBase: 'http://h/engines/' });
    await self.ready();
    expect(sent[0]).toEqual({ op: 'init', payload: { indexURL: 'http://h/engines/pyodide/' } });
  });
});
