import { createPythonEngine, type EngineProgress, type PythonEngine } from '@/engines';
import { ENGINE_BASE } from './engineHost';

/**
 * One Pyodide worker for the whole visit, like the SQL engines in engineHost.ts: moving from one problem to the
 * next costs nothing, and the 3 second `import pandas` is paid once.
 */
let engine: PythonEngine | null = null;
const listeners = new Set<(p: EngineProgress) => void>();

export function getPythonEngine(): PythonEngine {
  engine ??= createPythonEngine({
    assetBase: new URL(ENGINE_BASE, window.location.origin).href,
    onProgress: (p) => listeners.forEach((l) => l(p)),
  });
  return engine;
}

export function onPythonProgress(listener: (p: EngineProgress) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Start Pyodide early (list page, lesson page) so the first run is not a cold start. */
export function prefetchPython(): void {
  void getPythonEngine().ready().catch(() => undefined);
}

export function pythonProgressLabel(p: EngineProgress | null): string {
  if (!p) return 'מכינים את Python…';
  if (p.phase === 'download' && p.loaded != null && p.total) return `מורידים את Python: ${Math.round((p.loaded / p.total) * 100)}% (רק בפעם הראשונה)`;
  if (p.phase === 'packages') return `טוענים חבילות${p.label ? `: ${p.label}` : ''}… (בפעם הראשונה זה לוקח כמה שניות)`;
  if (p.phase === 'compile' || p.phase === 'init') return 'מפעילים את Python…';
  return 'מכינים את Python…';
}
