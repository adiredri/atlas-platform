import { useState } from 'react';
import { Button, Chip, cn } from '@/ui';

/*
  A miniature of the Silver step (transformations/_incremental.py): read only Bronze rows ingested after the
  watermark, keep the newest version per key, merge only if newer. Press the buttons and watch what changes.
*/

export interface Row {
  key: string;
  amount: number;
  ingested: number; // minutes counter standing in for _ingested_at
  file: string;
}

export interface Sim {
  bronze: Row[];
  silver: Record<string, Row>;
  watermark: number;
  lastRead: number | null;
  lastChanged: number | null;
  /** a message about the last button, e.g. a file the manifest refused */
  note?: string;
}

export const START: Sim = {
  bronze: [
    { key: 'T-1', amount: 100, ingested: 1, file: 'day1.csv' },
    { key: 'T-2', amount: 250, ingested: 1, file: 'day1.csv' },
  ],
  silver: {},
  watermark: 0,
  lastRead: null,
  lastChanged: null,
};

/** One Silver run. `ignoreWatermark` is --full-refresh. Pure, so it can be tested. */
export function runSilver(s: Sim, ignoreWatermark = false): Sim {
  const batch = s.bronze.filter((r) => ignoreWatermark || r.ingested > s.watermark);
  // newest version per key wins (ties: later file name)
  const latest = new Map<string, Row>();
  for (const r of batch) {
    const cur = latest.get(r.key);
    if (!cur || r.ingested > cur.ingested || (r.ingested === cur.ingested && r.file > cur.file)) latest.set(r.key, r);
  }
  const silver = { ...s.silver };
  let changed = 0;
  for (const r of latest.values()) {
    const cur = silver[r.key];
    if (!cur || r.ingested >= cur.ingested) {
      if (!cur || cur.amount !== r.amount || cur.ingested !== r.ingested) changed++;
      silver[r.key] = r;
    }
  }
  const wm = Math.max(s.watermark, ...Object.values(silver).map((r) => r.ingested), 0);
  return { ...s, silver, watermark: wm, lastRead: batch.length, lastChanged: changed, note: undefined };
}

export function addNew(s: Sim): Sim {
  const t = Math.max(0, ...s.bronze.map((r) => r.ingested)) + 1;
  const n = s.bronze.length + 1;
  return { ...s, bronze: [...s.bronze, { key: `T-${n}`, amount: 100 * n, ingested: t, file: `day${t}.csv` }] };
}

export function addCorrection(s: Sim): Sim {
  const t = Math.max(0, ...s.bronze.map((r) => r.ingested)) + 1;
  return { ...s, bronze: [...s.bronze, { key: 'T-1', amount: 175, ingested: t, file: `day${t}_fix.csv` }] };
}

/** The source re-sends a file that was already ingested: the file manifest (_ingest_log) refuses it, Bronze is unchanged. */
export function addReplayOfOld(s: Sim): Sim {
  return { ...s, note: 'day1.csv כבר נמצא במניפסט הקבצים שנקלטו, ולכן הוא לא נכנס שוב ל-Bronze.' };
}

function Table({ rows, caption }: { rows: Row[]; caption: string }) {
  return (
    <div dir="ltr" tabIndex={0} role="region" aria-label="מצב הטבלאות" className="overflow-x-auto rounded-lg border border-bd">
      <table className="w-full min-w-max text-start text-sm">
        <caption className="bg-s2 px-3 py-1.5 text-start font-semibold">{caption}</caption>
        <thead>
          <tr className="bg-s2">
            {['key', 'amount', '_ingested_at', '_source_file'].map((h) => (
              <th key={h} className="px-3 py-1.5 text-start font-mono font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={4} className="px-3 py-2 text-t2">
                (empty)
              </td>
            </tr>
          )}
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-bd">
              <td className="px-3 py-1.5 font-mono">{r.key}</td>
              <td className="px-3 py-1.5">{r.amount}</td>
              <td className="px-3 py-1.5">{r.ingested}</td>
              <td className="px-3 py-1.5 font-mono">{r.file}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function WatermarkReplay() {
  const [s, setS] = useState<Sim>(START);
  const silverRows = Object.values(s.silver);
  return (
    <div className="grid gap-3.5 rounded-lg border border-bd bg-s1 p-3.5">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setS(runSilver(s))}>הרץ Silver</Button>
        <Button variant="secondary" onClick={() => setS(runSilver(s, true))}>
          הרץ עם full refresh
        </Button>
        <Button variant="secondary" onClick={() => setS(addNew(s))}>
          קובץ חדש ב-Bronze
        </Button>
        <Button variant="secondary" onClick={() => setS(addCorrection(s))}>
          קובץ מתוקן
        </Button>
        <Button variant="secondary" onClick={() => setS(addReplayOfOld(s))}>
          הגשה חוזרת של קובץ שכבר נקלט
        </Button>
        <Button variant="quiet" onClick={() => setS(START)}>
          התחל מחדש
        </Button>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <Table rows={s.bronze} caption="Bronze (כל מה שהגיע)" />
        <Table rows={silverRows} caption="Silver (אחרי MERGE)" />
      </div>
      <div className="flex flex-wrap items-center gap-2" role="status" aria-live="polite">
        <Chip>
          watermark: <bdi dir="ltr">{s.watermark}</bdi>
        </Chip>
        {s.lastRead !== null && (
          <Chip tone={s.lastRead === 0 ? 'ok' : 'neutral'}>
            נקראו {s.lastRead} שורות, השתנו {s.lastChanged}
          </Chip>
        )}
        {s.lastRead === 0 && <span className={cn('text-sm text-ok-ink')}>ריצה חוזרת בלי נתונים חדשים לא משנה כלום. זו אידמפוטנטיות.</span>}
        {s.note && <span className="text-sm text-t2">{s.note}</span>}
      </div>
    </div>
  );
}
