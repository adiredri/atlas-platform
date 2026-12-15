import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button, ResultPanel } from '@/ui';
import type { EngineProgress } from '@/engines';
import { getPythonEngine, onPythonProgress, pythonProgressLabel } from './pythonHost';
import { runPythonProblem } from './usePythonRunner';
import type { RunOutput } from './useSqlRunner';
import { SqlEditor } from './SqlEditor';

/**
 * "שחק עם זה" for Python lessons: a runnable editor that shows what the code printed, the value of the last
 * expression and, for a pandas DataFrame, a table. It never grades anything. The lesson renderer mounts it for
 * lessons whose front matter says `widget: py-play` or `py-pandas` (see widgets.ts); the starter code comes from
 * the lesson's own "play" section.
 */
export function PyPlayground({ starter, filename = 'play.py', prefetchPandas = false }: { starter: string; filename?: string; prefetchPandas?: boolean }) {
  const [code, setCode] = useState(starter);
  const [out, setOut] = useState<RunOutput | null>(null);
  const [running, setRunning] = useState(false);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [progress, setProgress] = useState<EngineProgress | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    const off = onPythonProgress((p) => live && setProgress(p));
    getPythonEngine()
      .ready()
      .then(() => live && setPhase('ready'))
      .catch(() => live && setPhase('failed'));
    return () => {
      live = false;
      off();
    };
  }, [tick]);

  const run = async () => {
    if (phase !== 'ready') return;
    setRunning(true);
    try {
      // pandas lessons: the import line below would load it anyway, this only makes the wait visible in one place
      setOut(await runPythonProblem(prefetchPandas && !/import pandas/.test(code) ? `import pandas as pd\n${code}` : code, {}));
    } finally {
      setRunning(false);
    }
  };

  const hasTable = out !== null && out.columns.length > 0;
  return (
    <div className="grid gap-3">
      {phase === 'loading' && (
        <p role="status" className="text-sm text-t2">
          {pythonProgressLabel(progress)}
        </p>
      )}
      {phase === 'failed' && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-bad bg-bad-s p-2.5 text-sm text-bad-ink">
          <span>המנוע של Python לא נטען.</span>
          <Button size="sm" variant="secondary" onClick={() => { setPhase('loading'); setTick((n) => n + 1); }}>
            נסה שוב
          </Button>
        </div>
      )}
      <SqlEditor filename={filename} language="python" value={code} onChange={setCode} onRun={() => void run()} running={running} symbols>
        {out?.stdout && (
          <pre dir="ltr" aria-label="פלט ההדפסות" tabIndex={0} className="m-0 max-h-48 overflow-auto whitespace-pre-wrap border-t border-code-line bg-code-bg p-3 text-sm text-code-t">
            {out.stdout}
          </pre>
        )}
        {out && !out.error_he && out.lastValue !== undefined && !hasTable && (
          <pre dir="ltr" aria-label="ערך אחרון" tabIndex={0} className="m-0 max-h-32 overflow-auto whitespace-pre-wrap border-t border-code-line bg-s1 p-3 text-sm text-t1">
            {out.lastValue}
          </pre>
        )}
        {(hasTable || out?.error_he) && (
          <ResultPanel
            columns={out.columns}
            rows={out.rows}
            totalRows={out.rowCount}
            {...(out.error_he ? { errorHe: out.error_he } : {})}
            {...(out.error_raw ? { raw: out.error_raw } : {})}
            loading={running}
          />
        )}
        {!out && !running && (
          <p className="border-t border-code-line bg-s1 p-3 text-sm text-t2" dir="rtl">
            לחצו "הרץ" (או Ctrl+Enter) כדי לראות מה הקוד עושה. אפשר לשנות אותו ולנסות שוב.
          </p>
        )}
      </SqlEditor>
      <div>
        <Button variant="secondary" size="sm" onClick={() => { setCode(starter); setOut(null); }} icon={<RotateCcw className="size-3.5" aria-hidden="true" />}>
          אפס לקוד המקורי
        </Button>
      </div>
    </div>
  );
}
