import { createSqlEngine, type EngineProgress, type SqlEngine, type SqlEngineKind } from '@/engines';
import { CONTENT_BASE } from './content';

/**
 * One SQL engine per kind for the whole visit. Moving from one problem to the next only swaps the dataset,
 * so the worker (and, for DuckDB, the 34 MB download) is paid for once.
 */

export const ENGINE_BASE = '/engines/';

interface Host {
  engine: SqlEngine;
  listeners: Set<(p: EngineProgress) => void>;
}
const hosts = new Map<SqlEngineKind, Host>();

export function getEngine(kind: SqlEngineKind): SqlEngine {
  let h = hosts.get(kind);
  if (!h) {
    const listeners = new Set<(p: EngineProgress) => void>();
    const engine = createSqlEngine({
      kind,
      assetBase: new URL(ENGINE_BASE, window.location.origin).href,
      dataset: { contentBase: new URL(CONTENT_BASE, window.location.origin).href },
      onProgress: (p) => listeners.forEach((l) => l(p)),
    });
    h = { engine, listeners };
    hosts.set(kind, h);
  }
  return h.engine;
}

export function onEngineProgress(kind: SqlEngineKind, listener: (p: EngineProgress) => void): () => void {
  getEngine(kind);
  const set = (hosts.get(kind) as Host).listeners;
  set.add(listener);
  return () => set.delete(listener);
}

/** Start the small engine early (list page, lesson page) so the first run is instant. */
export function prefetchEngine(kind: SqlEngineKind = 'sqlite'): void {
  void getEngine(kind).ready().catch(() => undefined);
}

/** Label for the progress line while an engine starts. */
export function progressLabel(kind: SqlEngineKind, p: EngineProgress | null): string {
  const name = kind === 'duckdb' ? 'DuckDB' : 'SQLite';
  if (!p) return `מכינים את ${name}…`;
  if (p.phase === 'download' && p.loaded != null && p.total) {
    return `מורידים את ${name}: ${Math.round((p.loaded / p.total) * 100)}% (${(p.total / 1_048_576).toFixed(0)} MB, רק בפעם הראשונה)`;
  }
  if (p.phase === 'dataset') return 'טוענים את הטבלאות…';
  if (p.phase === 'compile' || p.phase === 'init') return `מפעילים את ${name}…`;
  return `מכינים את ${name}…`;
}
