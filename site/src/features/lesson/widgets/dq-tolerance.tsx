import { useState } from 'react';
import { Chip, cn } from '@/ui';

/*
  The tolerance rule of dq/expectations.py: a check passes when the failing share is at most max_failure_ratio
  OR the number of failing rows is at most max_failing_rows. Move the sliders to see when a run stops.
*/

export const MAX_RATIO = 0.02;
export const MAX_ROWS = 3;

export function checkPasses(failing: number, total: number, ratio = MAX_RATIO, floor = MAX_ROWS): boolean {
  const share = total ? failing / total : 0;
  return share <= ratio || failing <= floor;
}

export default function DqTolerance() {
  const [total, setTotal] = useState(40);
  const [failing, setFailing] = useState(2);
  const bad = Math.min(failing, total);
  const share = total ? (bad / total) * 100 : 0;
  const ok = checkPasses(bad, total);
  return (
    <div className="grid gap-3.5 rounded-lg border border-bd bg-s1 p-3.5">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5">
          <span className="font-semibold">
            שורות בקובץ היומי: <bdi dir="ltr">{total}</bdi>
          </span>
          <input type="range" min={10} max={2000} step={10} value={total} onChange={(e) => setTotal(Number(e.target.value))} className="w-full accent-pri" />
        </label>
        <label className="grid gap-1.5">
          <span className="font-semibold">
            שורות עם סימן הפוך: <bdi dir="ltr">{bad}</bdi>
          </span>
          <input type="range" min={0} max={Math.min(total, 100)} value={bad} onChange={(e) => setFailing(Number(e.target.value))} className="w-full accent-pri" />
        </label>
      </div>
      <div role="status" aria-live="polite" className={cn('grid gap-1 rounded-lg p-3.5', ok ? 'bg-ok-s text-ok-ink' : 'bg-bad-s text-bad-ink')}>
        <b className="text-lg">{ok ? 'הריצה ממשיכה. השורות הרעות הולכות להסגר' : 'הריצה נעצרת לפני התשלום'}</b>
        <span className="text-base">
          <bdi dir="ltr">{share.toFixed(1)}%</bdi> שורות כושלות. הגבול הוא <bdi dir="ltr">2%</bdi>, וגם עד <bdi dir="ltr">3</bdi> שורות תמיד עוברות.
        </span>
      </div>
      <Chip>הכלל: (אחוז כשלים ≤ 2%) או (מספר כשלים ≤ 3)</Chip>
    </div>
  );
}
