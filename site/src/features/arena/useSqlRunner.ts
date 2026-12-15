import { useCallback, useEffect, useState } from 'react';
import { check, type CheckOutcome, type CheckSpec, type DatasetSpec, type EngineProgress, type SqlEngineKind, type SqlResult } from '@/engines';
import { getEngine, onEngineProgress } from './engineHost';

export type RunnerPhase = 'loading' | 'ready' | 'failed';

/** A run's output as the problem page shows it. SQL fills the first part, Python adds what it printed. */
export interface RunOutput extends SqlResult {
  stdout?: string;
  /** Python only: repr of the last expression */
  lastValue?: string;
}

export interface RunnerState {
  phase: RunnerPhase;
  progress: EngineProgress | null;
  error: string | null;
  dataset: DatasetSpec | null;
}

/**
 * Loads a dataset into the shared engine of the given kind and runs queries on it.
 * `getDataset` must be stable for one problem (wrap it in useCallback or pass a module-level function).
 */
export function useSqlRunner(kind: SqlEngineKind, key: string, getDataset: () => Promise<DatasetSpec>, enabled = true) {
  const [retryTick, setRetryTick] = useState(0);
  const runKey = `${kind}|${key}|${retryTick}`;
  const [settled, setSettled] = useState<{ key: string; error: string | null; dataset: DatasetSpec | null } | null>(null);
  const [progress, setProgress] = useState<{ key: string; p: EngineProgress } | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const off = onEngineProgress(kind, (p) => live && setProgress({ key: runKey, p }));
    (async () => {
      try {
        const dataset = await getDataset();
        await getEngine(kind).load(dataset);
        if (live) setSettled({ key: runKey, error: null, dataset });
      } catch (e) {
        if (live) setSettled({ key: runKey, error: e instanceof Error ? e.message : String(e), dataset: null });
      }
    })();
    return () => {
      live = false;
      off();
    };
  }, [kind, runKey, getDataset, enabled]);

  const current = settled?.key === runKey ? settled : null;
  const state: RunnerState = {
    phase: !current ? 'loading' : current.error ? 'failed' : 'ready',
    progress: !current && progress?.key === runKey ? progress.p : null,
    error: current?.error ?? null,
    dataset: current?.dataset ?? null,
  };

  const run = useCallback(
    async (sql: string): Promise<SqlResult> => {
      setRunning(true);
      try {
        return await getEngine(kind).run(sql);
      } finally {
        setRunning(false);
      }
    },
    [kind],
  );

  const reset = useCallback(() => getEngine(kind).reset(), [kind]);
  const retry = useCallback(() => setRetryTick((n) => n + 1), []);
  return { ...state, running, run, reset, retry };
}

export function verdict(spec: CheckSpec, result: SqlResult, lang: 'sql' | 'python' = 'sql'): CheckOutcome {
  if (result.error_he)
    return {
      ok: false,
      kind: 'no_result',
      message_he: lang === 'python' ? 'הקוד נכשל, ולכן אין מה לבדוק. תקנו את השגיאה ונסו שוב.' : 'השאילתה נכשלה, ולכן אין מה לבדוק. תקנו את השגיאה ונסו שוב.',
    };
  return check(spec, result);
}
