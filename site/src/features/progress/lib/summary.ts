import type { WeeklyRow } from './types';

/** Monday of the week containing `d`, as YYYY-MM-DD in the browser's time zone (weeks start on Monday, like the server). */
export function mondayOf(d: Date): string {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const back = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - back);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
export const localDay = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The streak as the person would count it: the server value holds as of the last active day, so it is 0 after a missed day. */
export function effectiveStreak(current: number, lastActive: string | null, now: Date): number {
  if (!lastActive || current <= 0) return 0;
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return lastActive >= localDay(y) ? current : 0;
}

export interface WeekGoal {
  minutes: number;
  lessons: number;
  problems: number;
  /** 0..1 against the weekly minutes goal */
  ratio: number;
  /** minutes still missing, 0 when the goal is met */
  minutesLeft: number;
}
export function weekGoal(weekly: readonly WeeklyRow[], goalMinutes: number, now: Date): WeekGoal {
  const row = weekly.find((w) => w.week_start === mondayOf(now));
  const minutes = row?.minutes ?? 0;
  return {
    minutes,
    lessons: row?.lessons ?? 0,
    problems: row?.problems ?? 0,
    ratio: goalMinutes > 0 ? Math.min(1, minutes / goalMinutes) : 0,
    minutesLeft: Math.max(0, goalMinutes - minutes),
  };
}

/** The last `n` weeks (oldest first), filling weeks without activity with zeros. */
export function lastWeeks(weekly: readonly WeeklyRow[], now: Date, n = 8): WeeklyRow[] {
  const out: WeeklyRow[] = [];
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(start);
    d.setDate(d.getDate() - i * 7);
    const key = localDay(d);
    out.push(weekly.find((w) => w.week_start === key) ?? { week_start: key, minutes: 0, lessons: 0, problems: 0, points: 0 });
  }
  return out;
}

/** "ראשון" ... "שבת" */
export const DAY_HE = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'] as const;

/** The weekly card is shown from Saturday evening (the week is about to turn) until Monday. */
export function isSummaryTime(now: Date): boolean {
  const day = now.getDay();
  return (day === 6 && now.getHours() >= 18) || day === 0;
}
