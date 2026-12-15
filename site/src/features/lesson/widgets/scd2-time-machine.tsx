import { useState } from 'react';
import { Chip, IsoNode, Ltr, SegmentedControl, cn } from '@/ui';

/*
  The SCD2 "time machine" (spec #lesson). One agent, three versions. Move the transaction date and choose how the
  dimension is joined: only the current row (what happens without history), or the row valid on that day.
  The tiers and rates are illustrative; the real ones come from agent_tier_history and commission_plans.
*/

interface Version {
  sk: string;
  tier: string;
  rate: number;
  start: string;
  end: string | null;
  current: boolean;
}
export const VERSIONS: Version[] = [
  { sk: 'A-1042_1', tier: 'Silver', rate: 8, start: '2024-01-01', end: '2025-03-31', current: false },
  { sk: 'A-1042_2', tier: 'Gold', rate: 10, start: '2025-04-01', end: '2026-06-30', current: false },
  { sk: 'A-1042_3', tier: 'Platinum', rate: 12, start: '2026-07-01', end: null, current: true },
];
export const PREMIUM = 10000;

/** Month index 0 = January 2024 ... 35 = December 2026; the 15th of that month. */
export function monthDate(i: number): string {
  const y = 2024 + Math.floor(i / 12);
  const m = (i % 12) + 1;
  return `${y}-${String(m).padStart(2, '0')}-15`;
}

export function versionOn(date: string): Version {
  return VERSIONS.find((v) => date >= v.start && (!v.end || date <= v.end)) ?? VERSIONS[VERSIONS.length - 1]!;
}

export function commission(date: string, method: 'scd1' | 'scd2') {
  const right = versionOn(date);
  const used = method === 'scd2' ? right : VERSIONS[VERSIONS.length - 1]!;
  const pay = (PREMIUM * used.rate) / 100;
  const should = (PREMIUM * right.rate) / 100;
  return { used, right, pay, should, diff: pay - should };
}

const ils = (n: number) => `${n.toLocaleString('he-IL')} ₪`;
const fmt = (d: string) => d.split('-').reverse().join('.');

export default function Scd2TimeMachine() {
  const [month, setMonth] = useState(14);
  const [method, setMethod] = useState<'scd1' | 'scd2'>('scd1');
  const date = monthDate(month);
  const r = commission(date, method);
  return (
    <div className="grid gap-3.5 rounded-lg border border-bd bg-s1 p-3.5">
      <div className="grid gap-1.5">
        <label htmlFor="tm-date" className="font-semibold">
          תאריך העסקה: <bdi dir="ltr">{fmt(date)}</bdi>
        </label>
        <input id="tm-date" type="range" min={0} max={35} value={month} onChange={(e) => setMonth(Number(e.target.value))} className="w-full accent-pri" aria-valuetext={fmt(date)} />
      </div>
      <SegmentedControl
        label="שיטת החיבור"
        value={method}
        onValueChange={(v) => setMethod(v as 'scd1' | 'scd2')}
        items={[
          { value: 'scd1', label: 'רק הגרסה הנוכחית' },
          { value: 'scd2', label: 'הגרסה שהייתה בתוקף' },
        ]}
      />
      <div dir="ltr" tabIndex={0} role="region" aria-label="טבלת גרסאות" className="overflow-x-auto rounded-lg border border-bd">
        <table className="w-full min-w-max text-start text-sm">
          <thead className="bg-s2">
            <tr>
              {['agent_sk', 'tier', 'rate', 'effective_start', 'effective_end', 'is_current'].map((h) => (
                <th key={h} className="px-3 py-2 text-start font-mono font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {VERSIONS.map((v) => (
              <tr key={v.sk} className={cn('border-t border-bd', v.sk === r.used.sk && 'bg-pri-s font-semibold')}>
                <td className="px-3 py-2 font-mono">{v.sk}</td>
                <td className="px-3 py-2">{v.tier}</td>
                <td className="px-3 py-2">{v.rate}%</td>
                <td className="px-3 py-2 font-mono">{v.start}</td>
                <td className="px-3 py-2 font-mono">{v.end ?? 'NULL'}</td>
                <td className="px-3 py-2 font-mono">{String(v.current)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid gap-2 sm:grid-cols-3" role="status" aria-live="polite">
        <div className="rounded-lg bg-s2 p-3">
          <span className="block text-sm text-t2">שיעור שנבחר</span>
          <b className="text-lg">
            <Ltr>{r.used.rate}%</Ltr> <span className="text-sm font-normal text-t2">(<IsoNode>{r.used.tier}</IsoNode>)</span>
          </b>
        </div>
        <div className="rounded-lg bg-s2 p-3">
          <span className="block text-sm text-t2">עמלה על {ils(PREMIUM)} פרמיה</span>
          <b className="text-lg">{ils(r.pay)}</b>
        </div>
        <div className={cn('rounded-lg p-3', r.diff ? 'bg-bad-s text-bad-ink' : 'bg-ok-s text-ok-ink')}>
          <span className="block text-sm">פער מהעמלה הנכונה</span>
          {r.diff === 0 ? <b className="text-lg">אין פער</b> : <b className="text-lg"><bdi dir="ltr">{r.diff > 0 ? '+' : ''}{ils(r.diff)}</bdi> {r.diff > 0 ? 'תשלום יתר' : 'תשלום חסר'}</b>}
        </div>
      </div>
      <Chip>המספרים להמחשה בלבד</Chip>
    </div>
  );
}
