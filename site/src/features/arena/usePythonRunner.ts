import { useCallback, useEffect, useState } from 'react';
import type { EngineProgress } from '@/engines';
import { getPythonEngine, onPythonProgress } from './pythonHost';
import type { ArenaProblem } from './problem';
import type { RunOutput, RunnerState } from './useSqlRunner';

const MAX_ROWS = 200;

/** The learner forgot to set `result`: say so in plain words instead of a NameError. */
export const MISSING_RESULT_HE = 'הקוד לא יצר משתנה בשם result. בסוף הקוד כתבו result = ... עם התשובה.';

/** What a run needs from a problem. A lesson playground passes only `code`. */
export interface PythonRunSpec {
  prelude?: string;
  epilogue?: string;
  /** turn `result` into a table (arena problems); playgrounds show stdout and the last expression instead */
  columns?: string[];
}

export async function runPythonProblem(code: string, spec: PythonRunSpec): Promise<RunOutput> {
  const arena = spec.columns !== undefined;
  const r = await getPythonEngine().run(code, {
    ...(spec.prelude ? { prelude: spec.prelude } : {}),
    ...(spec.epilogue ? { epilogue: spec.epilogue } : {}),
    ...(arena ? { capture: { variable: 'result', columns: spec.columns } } : {}),
  });
  const missing = arena && r.error_raw !== null && /name 'result' is not defined/.test(r.error_raw);
  const rows = r.table?.rows ?? [];
  return {
    columns: r.table?.columns ?? [],
    rows: rows.slice(0, MAX_ROWS),
    error_he: missing ? MISSING_RESULT_HE : r.error_he,
    error_raw: r.error_raw,
    ms: r.ms,
    truncated: rows.length > MAX_ROWS,
    rowCount: rows.length,
    stdout: [r.stdout, r.stderr].filter(Boolean).join('\n'),
    ...(r.result !== null ? { lastValue: r.result } : {}),
  };
}

/**
 * The Python twin of useSqlRunner: starts Pyodide (once per visit) and runs a problem's code with its prelude and
 * epilogue. Same state shape, so the problem page does not care which language it is showing.
 */
export function usePythonRunner(problem: ArenaProblem | null, enabled: boolean) {
  const [retryTick, setRetryTick] = useState(0);
  const [settled, setSettled] = useState<{ tick: number; error: string | null } | null>(null);
  const [progress, setProgress] = useState<EngineProgress | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const off = onPythonProgress((p) => live && setProgress(p));
    getPythonEngine()
      .ready()
      .then(() => live && setSettled({ tick: retryTick, error: null }))
      .catch((e: unknown) => live && setSettled({ tick: retryTick, error: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
      off();
    };
  }, [enabled, retryTick]);

  const current = settled?.tick === retryTick ? settled : null;
  const state: RunnerState = {
    phase: !current ? 'loading' : current.error ? 'failed' : 'ready',
    progress: !current ? progress : null,
    error: current?.error ?? null,
    dataset: null,
  };

  const run = useCallback(
    async (code: string): Promise<RunOutput> => {
      setRunning(true);
      try {
        return await runPythonProblem(code, {
          prelude: problem?.pythonPrelude ?? '',
          epilogue: problem?.pythonEpilogue ?? '',
          columns: problem?.check.expected.columns ?? [],
        });
      } finally {
        setRunning(false);
      }
    },
    [problem],
  );

  const reset = useCallback(async () => undefined, []);
  const retry = useCallback(() => setRetryTick((n) => n + 1), []);
  return { ...state, running, run, reset, retry };
}
