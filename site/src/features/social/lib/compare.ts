import type { SkillDef, WeakRow, WeeklyRow } from '@/features/progress/lib/types';

/** What one side of "ראש בראש" looks like. `null` means "this person's privacy setting hides it". */
export interface PersonView {
  id: string;
  name: string;
  isMe: boolean;
  lessons: number;
  problems: number;
  minutes: number;
  points: number;
  streak: number;
  /** the last 8 weeks, oldest first, with zeros for quiet weeks */
  weeks: WeeklyRow[];
  xp: Record<string, number>;
  levels: Record<string, number>;
  readability: number | null;
  readiness: number | null;
  attempts: Map<string, AttemptInfo> | null;
  weak: WeakRow[] | null;
}

export interface AttemptInfo {
  attempts: number;
  passed: boolean;
  bestMs: number | null;
  lastAt: string | null;
}

export interface Insight {
  id: string;
  text: string;
  tone: 'ok' | 'warn' | 'neutral';
}

export interface InsightContext {
  skills: SkillDef[];
  goalMinutes: number;
  now: Date;
  /** term id to Hebrew name, for the shared weak spots */
  termNames?: Record<string, string>;
}

/** "ב-SQL ובמידול": each item takes the prefix "ב" (with a hyphen before Latin letters), the last one is joined with "ו". */
export function inList(xs: string[]): string {
  const withB = xs.map((x) => (/^[A-Za-z0-9]/.test(x) ? `ב-${x}` : `ב${x}`));
  return withB.length <= 1 ? (withB[0] ?? '') : `${withB.slice(0, -1).join(', ')} ו${withB[withB.length - 1]}`;
}

/** Skills where `a` is clearly ahead of `b`: a higher level, or the same level with at least 10 more xp. Largest gap first. */
export function leadingSkills(a: PersonView, b: PersonView, skills: readonly SkillDef[]): SkillDef[] {
  const gap = (s: SkillDef) => (a.levels[s.id] ?? 0) * 1000 + (a.xp[s.id] ?? 0) - ((b.levels[s.id] ?? 0) * 1000 + (b.xp[s.id] ?? 0));
  return skills
    .filter((s) => {
      const la = a.levels[s.id] ?? 0;
      const lb = b.levels[s.id] ?? 0;
      return la > lb || (la === lb && (a.xp[s.id] ?? 0) - (b.xp[s.id] ?? 0) >= 10);
    })
    .sort((x, y) => gap(y) - gap(x) || x.id.localeCompare(y.id));
}

/** Weekly minutes change between the last full week and the average of the three weeks before it. null when there is no baseline. */
export function paceChange(weeks: readonly WeeklyRow[]): number | null {
  if (weeks.length < 5) return null;
  const last = weeks[weeks.length - 2]!.minutes;
  const before = weeks.slice(-5, -2).map((w) => w.minutes);
  const avg = before.reduce((s, n) => s + n, 0) / before.length;
  if (avg < 20) return null;
  return Math.round(((last - avg) / avg) * 100);
}

/** Open weak spots that both people share, by term when there is one and by skill otherwise. */
export function sharedWeakness(a: PersonView, b: PersonView): string[] {
  if (!a.weak || !b.weak) return [];
  const key = (w: WeakRow) => w.term || w.skill;
  const open = (xs: WeakRow[]) => new Set(xs.filter((w) => w.status === 'open').map(key));
  const bs = open(b.weak);
  return [...open(a.weak)].filter((k) => bs.has(k)).sort();
}

/** Days left in the week including today; Saturday is the last day (the site's week runs Sunday to Saturday). */
export const daysLeftInWeek = (now: Date): number => 7 - now.getDay();

/**
 * The text insights of the compare screen, from the numbers only (no AI, so it is instant and free).
 * `me` is the viewer; `them` the friend. Every sentence is about one fact that can be checked on the screen.
 */
export function buildInsights(me: PersonView, them: PersonView, ctx: InsightContext): Insight[] {
  const out: Insight[] = [];
  const mine = leadingSkills(me, them, ctx.skills).slice(0, 3).map((s) => s.he);
  const theirs = leadingSkills(them, me, ctx.skills).slice(0, 3).map((s) => s.he);
  if (mine.length && theirs.length) out.push({ id: 'leads', tone: 'neutral', text: `אתה מוביל ${inList(mine)}. ${them.name} מוביל ${inList(theirs)}.` });
  else if (mine.length) out.push({ id: 'leads', tone: 'ok', text: `אתה מוביל ${inList(mine)}, ו${them.name} עוד לא עקף אותך באף מיומנות.` });
  else if (theirs.length) out.push({ id: 'leads', tone: 'neutral', text: `${them.name} מוביל ${inList(theirs)}. שווה לשאול אותו על זה.` });

  const change = paceChange(me.weeks);
  if (change !== null && change <= -25) out.push({ id: 'pace-down', tone: 'warn', text: `הקצב שלך ירד ב-${Math.abs(change)}% בשבוע שעבר לעומת שלושת השבועות שלפניו.` });
  if (change !== null && change >= 25) out.push({ id: 'pace-up', tone: 'ok', text: `הקצב שלך עלה ב-${change}% בשבוע שעבר לעומת שלושת השבועות שלפניו.` });

  const thisWeek = me.weeks[me.weeks.length - 1]?.minutes ?? 0;
  const left = Math.max(0, ctx.goalMinutes - thisWeek);
  if (ctx.goalMinutes > 0) {
    if (left === 0) out.push({ id: 'goal', tone: 'ok', text: 'עמדת ביעד הדקות של השבוע.' });
    else {
      const perDay = Math.ceil(left / Math.max(1, daysLeftInWeek(ctx.now)));
      out.push({ id: 'goal', tone: 'neutral', text: `כדי לעמוד ביעד השבועי חסרות לך ${left} דקות, בערך ${perDay} דקות ביום עד סוף השבוע.` });
    }
  }

  if (me.streak !== them.streak) {
    out.push({
      id: 'streak',
      tone: me.streak > them.streak ? 'ok' : 'neutral',
      text: me.streak > them.streak ? `הרצף שלך (${me.streak} ימים) ארוך מהרצף של ${them.name} (${them.streak}).` : `הרצף של ${them.name} (${them.streak} ימים) ארוך משלך (${me.streak}).`,
    });
  }

  const shared = sharedWeakness(me, them).map((k) => ctx.termNames?.[k] ?? k.replace(/-/g, ' '));
  if (shared.length) out.push({ id: 'shared-weak', tone: 'neutral', text: `שניכם מתקשים ${inList(shared.slice(0, 3))}. מתאים לתרגל יחד: שלחו אחד לשני אתגר בנושא.` });

  if (them.readability === null || them.attempts === null) {
    out.push({ id: 'privacy', tone: 'neutral', text: `${them.name} שיתף סיכום בלבד, ולכן קריאות הפרויקט והשוואת השאלות לא מוצגות.` });
  }
  return out;
}

export interface HeadToHeadRow {
  problem: string;
  me: AttemptInfo;
  them: AttemptInfo;
  winner: 'me' | 'them' | 'tie';
}

/** Who did better on one problem: solved beats unsolved, then fewer attempts, then the faster best time. */
export function judge(a: AttemptInfo, b: AttemptInfo): 'me' | 'them' | 'tie' {
  if (a.passed !== b.passed) return a.passed ? 'me' : 'them';
  if (!a.passed) return 'tie';
  if (a.attempts !== b.attempts) return a.attempts < b.attempts ? 'me' : 'them';
  if (a.bestMs !== null && b.bestMs !== null && a.bestMs !== b.bestMs) return a.bestMs < b.bestMs ? 'me' : 'them';
  return 'tie';
}

/** The problems both people tried, most recent first. */
export function headToHead(me: Map<string, AttemptInfo>, them: Map<string, AttemptInfo>): HeadToHeadRow[] {
  const rows: HeadToHeadRow[] = [];
  for (const [problem, a] of me) {
    const b = them.get(problem);
    if (!b || a.attempts === 0 || b.attempts === 0) continue;
    rows.push({ problem, me: a, them: b, winner: judge(a, b) });
  }
  const at = (r: HeadToHeadRow) => Math.max(Date.parse(r.me.lastAt ?? '') || 0, Date.parse(r.them.lastAt ?? '') || 0);
  return rows.sort((x, y) => at(y) - at(x) || x.problem.localeCompare(y.problem));
}

/** Axes for the radar: the skills either person has started, strongest first, at most `max` of them. */
export function radarSkills(a: PersonView, b: PersonView, skills: readonly SkillDef[], max = 8): SkillDef[] {
  const score = (s: SkillDef) => Math.max(a.xp[s.id] ?? 0, b.xp[s.id] ?? 0);
  return skills
    .filter((s) => score(s) > 0)
    .sort((x, y) => score(y) - score(x) || x.id.localeCompare(y.id))
    .slice(0, max);
}

const round = (n: number) => Math.round(n * 100) / 100;

/** A point on the radar for axis `i` of `n` at `ratio` (0..1) of the radius, starting at the top and going clockwise. */
export function radarPoint(i: number, n: number, ratio: number, cx: number, cy: number, r: number): [number, number] {
  const a = (Math.PI * 2 * i) / n - Math.PI / 2;
  return [round(cx + Math.cos(a) * r * ratio), round(cy + Math.sin(a) * r * ratio)];
}

/** SVG `points` for one person's layer. Levels run 0..4, drawn as 0..1, with a floor so a level-0 skill is still visible. */
export function radarPolygon(levels: Record<string, number>, axes: readonly SkillDef[], cx: number, cy: number, r: number): string {
  return axes.map((s, i) => radarPoint(i, axes.length, Math.max(0.04, (levels[s.id] ?? 0) / 4), cx, cy, r).join(',')).join(' ');
}

/** Both people's last 8 weeks as chart series, with the weekly goal as the "pace needed" reference. */
export function paceSeries(me: PersonView, them: PersonView, goalMinutes: number) {
  const max = Math.max(goalMinutes, ...me.weeks.map((w) => w.minutes), ...them.weeks.map((w) => w.minutes), 1);
  return { weeks: me.weeks.map((w) => w.week_start), max, me: me.weeks.map((w) => w.minutes), them: them.weeks.map((w) => w.minutes), goal: goalMinutes };
}
