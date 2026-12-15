import { useId } from 'react';
import type { SkillDef } from '@/features/progress/lib/types';
import { LEVEL_HE } from '@/features/progress/lib/readiness';
import { paceSeries, radarPoint, radarPolygon, type PersonView } from './lib/compare';

/*
  Two small SVG charts for "ראש בראש". Colours come from tokens through `currentColor`; the two people are also told apart by
  shape (solid line and circles for me, dashed line and squares for the friend), so the chart does not rely on colour. A text
  table with the same numbers sits next to each chart for screen readers.
*/

const SIZE = 240;
const C = SIZE / 2;
const R = 84;

export function Radar({ axes, me, them }: { axes: SkillDef[]; me: PersonView; them: PersonView }) {
  const titleId = useId();
  if (axes.length < 3) return <p className="text-sm text-t2">כשיש לשניכם לפחות שלוש מיומנויות שהתחלתם, תופיע כאן מפת מיומנויות.</p>;
  return (
    <figure className="m-0 grid gap-2">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-labelledby={titleId} className="mx-auto h-auto w-full max-w-sm overflow-visible">
        <title id={titleId}>מפת מיומנויות: אני מול {them.name}, רמות 0 עד 4</title>
        {[0.25, 0.5, 0.75, 1].map((k) => (
          <polygon key={k} points={axes.map((_, i) => radarPoint(i, axes.length, k, C, C, R).join(',')).join(' ')} className="fill-none stroke-bd" strokeWidth="1" />
        ))}
        {axes.map((_, i) => {
          const [x, y] = radarPoint(i, axes.length, 1, C, C, R);
          return <line key={i} x1={C} y1={C} x2={x} y2={y} className="stroke-bd" strokeWidth="1" />;
        })}
        <polygon points={radarPolygon(them.levels, axes, C, C, R)} className="fill-vio/15 stroke-vio" strokeWidth="2" strokeDasharray="5 3" />
        <polygon points={radarPolygon(me.levels, axes, C, C, R)} className="fill-pri/20 stroke-pri" strokeWidth="2" />
        {axes.map((s, i) => {
          const [x, y] = radarPoint(i, axes.length, 1.2, C, C, R);
          return (
            <text key={s.id} x={x} y={y} textAnchor={x < C - 4 ? 'end' : x > C + 4 ? 'start' : 'middle'} dominantBaseline="middle" className="fill-t1" fontSize="10">
              {s.he}
            </text>
          );
        })}
      </svg>
      <figcaption className="flex flex-wrap justify-center gap-4 text-xs text-t2">
        <span className="inline-flex items-center gap-1.5">
          <i aria-hidden="true" className="inline-block h-0.5 w-5 bg-pri" /> אני
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i aria-hidden="true" className="inline-block h-0 w-5 border-t-2 border-dashed border-vio" /> {them.name}
        </span>
      </figcaption>
      <details className="text-sm">
        <summary className="cursor-pointer text-pri-ink">הנתונים כטבלה</summary>
        <table className="mt-2 w-full border-collapse text-start text-sm">
          <caption className="sr-only">רמת כל מיומנות, שלי ושל {them.name}</caption>
          <thead>
            <tr className="text-t2">
              <th scope="col" className="p-1.5 text-start font-semibold">מיומנות</th>
              <th scope="col" className="p-1.5 text-start font-semibold">אני</th>
              <th scope="col" className="p-1.5 text-start font-semibold">{them.name}</th>
            </tr>
          </thead>
          <tbody>
            {axes.map((s) => (
              <tr key={s.id} className="border-t border-bd">
                <th scope="row" className="p-1.5 text-start font-normal">{s.he}</th>
                <td className="p-1.5">{LEVEL_HE[me.levels[s.id] ?? 0]}</td>
                <td className="p-1.5">{LEVEL_HE[them.levels[s.id] ?? 0]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

const W = 320;
const H = 150;
const PAD = { l: 8, r: 8, t: 10, b: 20 };

export function PaceChart({ me, them, goalMinutes }: { me: PersonView; them: PersonView; goalMinutes: number }) {
  const titleId = useId();
  const s = paceSeries(me, them, goalMinutes);
  const x = (i: number) => PAD.l + (i * (W - PAD.l - PAD.r)) / Math.max(1, s.weeks.length - 1);
  const y = (v: number) => H - PAD.b - (v / s.max) * (H - PAD.t - PAD.b);
  const line = (xs: number[]) => xs.map((v, i) => `${x(i)},${y(v)}`).join(' ');
  const date = (iso: string) => new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'numeric' }).format(new Date(`${iso}T12:00:00`));
  return (
    <figure className="m-0 grid gap-2">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={titleId} className="h-auto w-full">
        <title id={titleId}>דקות לימוד בשמונה השבועות האחרונים: אני מול {them.name}</title>
        {goalMinutes > 0 && (
          <>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(goalMinutes)} y2={y(goalMinutes)} className="stroke-t2" strokeWidth="1" strokeDasharray="2 4" />
            <text x={W - PAD.r} y={y(goalMinutes) - 3} textAnchor="end" className="fill-t2" fontSize="8">
              הקצב הנדרש: {goalMinutes} דק׳ בשבוע
            </text>
          </>
        )}
        <polyline points={line(s.them)} fill="none" className="stroke-vio" strokeWidth="2" strokeDasharray="5 3" />
        <polyline points={line(s.me)} fill="none" className="stroke-pri" strokeWidth="2" />
        {s.me.map((v, i) => (
          <circle key={`m${i}`} cx={x(i)} cy={y(v)} r="2.5" className="fill-pri" />
        ))}
        {s.them.map((v, i) => (
          <rect key={`t${i}`} x={x(i) - 2.5} y={y(v) - 2.5} width="5" height="5" className="fill-vio" />
        ))}
        {[0, s.weeks.length - 1].map((i) => (
          <text key={i} x={x(i)} y={H - 5} textAnchor={i === 0 ? 'start' : 'end'} className="fill-t2" fontSize="8">
            {date(s.weeks[i]!)}
          </text>
        ))}
      </svg>
      <figcaption className="flex flex-wrap justify-center gap-4 text-xs text-t2">
        <span className="inline-flex items-center gap-1.5">
          <i aria-hidden="true" className="inline-block size-2 rounded-full bg-pri" /> אני
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i aria-hidden="true" className="inline-block size-2 bg-vio" /> {them.name}
        </span>
      </figcaption>
      <details className="text-sm">
        <summary className="cursor-pointer text-pri-ink">הנתונים כטבלה</summary>
        <table className="mt-2 w-full border-collapse text-sm">
          <caption className="sr-only">דקות לימוד בכל שבוע</caption>
          <thead>
            <tr className="text-t2">
              <th scope="col" className="p-1.5 text-start font-semibold">שבוע שמתחיל ב</th>
              <th scope="col" className="p-1.5 text-start font-semibold">אני</th>
              <th scope="col" className="p-1.5 text-start font-semibold">{them.name}</th>
            </tr>
          </thead>
          <tbody>
            {s.weeks.map((w, i) => (
              <tr key={w} className="border-t border-bd">
                <th scope="row" className="p-1.5 text-start font-normal">{date(w)}</th>
                <td className="p-1.5">{s.me[i]}</td>
                <td className="p-1.5">{s.them[i]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
