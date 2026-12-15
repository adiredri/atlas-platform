import { useCallback, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button, ResultPanel } from '@/ui';
import type { SqlEngineKind, SqlResult } from '@/engines';
import { CONTENT_BASE } from './content';
import { loadDataset } from '@/engines';
import { progressLabel } from './engineHost';
import { SchemaPanel } from './SchemaPanel';
import { SqlEditor } from './SqlEditor';
import { useSqlRunner } from './useSqlRunner';

/**
 * "שחק עם זה": a small runnable SQL editor on one of the course datasets, for lesson pages.
 * It never grades anything. The lesson renderer mounts it for lessons whose front matter has `widget: sql-<dataset>`
 * (see widgets.ts) and gives it the starter query.
 */
export function SqlPlayground({
  dataset,
  engine = 'sqlite',
  starter,
  filename = 'play.sql',
}: {
  dataset: string;
  engine?: SqlEngineKind;
  starter: string;
  filename?: string;
}) {
  const [code, setCode] = useState(starter);
  const [result, setResult] = useState<SqlResult | null>(null);
  const getDataset = useCallback(() => loadDataset(dataset, { contentBase: new URL(CONTENT_BASE, window.location.origin).href }), [dataset]);
  const runner = useSqlRunner(engine, `play:${dataset}`, getDataset);

  const run = async () => {
    if (runner.phase !== 'ready') return;
    setResult(await runner.run(code));
  };

  return (
    <div className="grid gap-3">
      {runner.phase === 'loading' && (
        <p role="status" className="text-sm text-t2">
          {progressLabel(engine, runner.progress)}
        </p>
      )}
      {runner.phase === 'failed' && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-bad bg-bad-s p-2.5 text-sm text-bad-ink">
          <span>המנוע או הטבלאות לא נטענו.</span>
          <Button size="sm" variant="secondary" onClick={runner.retry}>
            נסה שוב
          </Button>
        </div>
      )}
      <SqlEditor filename={filename} value={code} onChange={setCode} onRun={() => void run()} running={runner.running} symbols>
        <ResultPanel
          {...(result
            ? {
                columns: result.columns,
                rows: result.rows,
                totalRows: result.rowCount,
                ...(result.error_he ? { errorHe: result.error_he } : {}),
                ...(result.error_raw ? { raw: result.error_raw } : {}),
              }
            : {})}
          loading={runner.running}
        />
      </SqlEditor>
      <div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            setCode(starter);
            setResult(null);
          }}
          icon={<RotateCcw className="size-3.5" aria-hidden="true" />}
        >
          אפס לשאילתה המקורית
        </Button>
      </div>
      <details>
        <summary className="cursor-pointer text-sm font-semibold">הטבלאות בדוגמה</summary>
        <div className="pt-2">
          <SchemaPanel dataset={runner.dataset} />
        </div>
      </details>
    </div>
  );
}
