/**
 * Where the engines' static files live, and how workers are spawned.
 *
 * Artifact sandbox rules (measured, see docs/adr/0015-course-runtime.md):
 * - `fetch`/XHR work only against the artifact's own files and `blob:` URLs,
 *   so every engine asset (wasm, wheels, workers) ships as an own file.
 * - Workers run from own files or `blob:`. Relative URLs fail inside a blob
 *   worker, so URLs are always passed absolute.
 */

import type { WorkerLike } from './rpc';

/** Absolute URL of the directory that holds the engine assets (`.../engines/`). */
export function resolveAssetBase(base?: string): string {
  let b = base;
  if (b === undefined) {
    const doc = (globalThis as { document?: { baseURI?: string } }).document;
    const root = doc?.baseURI ?? (globalThis as { location?: { href?: string } }).location?.href;
    if (!root) throw new Error('assetBase is required outside a browser page');
    b = new URL('engines/', root).href;
  }
  return b.endsWith('/') ? b : `${b}/`;
}

export function assetUrl(assetBase: string, file: string): string {
  return new URL(file, assetBase).href;
}

/** Spawn a classic worker from one of the engine's own files. */
export function spawnWorker(assetBase: string, file: string): WorkerLike {
  return new Worker(assetUrl(assetBase, file)) as unknown as WorkerLike;
}
