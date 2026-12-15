import type { DatasetSpec } from '@/engines';
import { Ltr } from '@/ui';

const SAMPLE_ROWS = 5;

/** The tables of the problem: name, columns with types, and the first rows, so the learner can see the data before writing. */
export function SchemaPanel({ dataset }: { dataset: DatasetSpec | null }) {
  if (!dataset) return <p className="text-sm text-t2">הטבלאות נטענות…</p>;
  const tables = Object.entries(dataset.tables);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {dataset.title_he && <p className="text-sm text-t2">{dataset.title_he}</p>}
      {tables.map(([name, t]) => (
        <details key={name} open={tables.length <= 2} className="rounded-md border border-bd bg-s1">
          <summary className="flex cursor-pointer flex-wrap items-center gap-2 px-3 py-2 text-sm font-semibold">
            <Ltr mono className="text-t1">
              {name}
            </Ltr>
            <span className="font-normal text-t2">
              {t.columns.length} עמודות, {t.rows.length} שורות
            </span>
          </summary>
          <div className="overflow-x-auto px-3 pb-3" dir="ltr" tabIndex={0} role="group" aria-label={`נתוני הדוגמה של ${name}`}>
            <table className="w-full border-collapse font-mono text-xs">
              <thead>
                <tr>
                  {t.columns.map((c) => (
                    <th key={c.name} scope="col" className="border-b border-bd px-2 py-1 text-start align-bottom whitespace-nowrap">
                      <span className="block font-semibold text-t1">{c.name}</span>
                      <span className="block font-normal text-t2">{c.type.toLowerCase()}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {t.rows.slice(0, SAMPLE_ROWS).map((r, i) => (
                  <tr key={i}>
                    {r.map((v, j) => (
                      <td key={j} className="border-b border-bd px-2 py-1 text-start whitespace-nowrap">
                        {v === null ? <span className="text-t2 italic">NULL</span> : String(v)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {t.rows.length > SAMPLE_ROWS && (
              <p dir="rtl" className="mt-1.5 text-xs text-t2">
                מוצגות {SAMPLE_ROWS} שורות מתוך {t.rows.length}.
              </p>
            )}
          </div>
        </details>
      ))}
    </div>
  );
}
