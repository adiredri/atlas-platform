import type { ReactNode } from 'react';
import { Flame, Lock, Target, Trophy } from 'lucide-react';
import { AppLink, Badge, Button, Chip, IsoNode, Ltr, ProgressBar, ProgressRing, cn } from '@/ui';
import type { RoleDef, SkillDef, WeakRow, WeeklyRow } from './lib/types';
import { LEVEL_HE, levelProgress, missingToTarget, type Readiness } from './lib/readiness';
import { weakReasonHe } from './lib/weak';
import type { AchievementState } from './lib/achievements';
import { Panel } from './Frame';

export const WEEK_GOAL_MINUTES = 90;

/** Which role the learner is aiming at: one radio group, the same on the path page, the progress page and the interview room. */
export function RolePicker({ roles, value, onChange, label = 'התפקיד שאני מכוון אליו' }: { roles: RoleDef[]; value: string; onChange: (id: string) => void; label?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {roles.map((r) => (
        <button
          key={r.id}
          type="button"
          role="radio"
          aria-checked={r.id === value}
          onClick={() => onChange(r.id)}
          className={cn('min-h-touch rounded-full border px-3.5 text-sm font-semibold lg:min-h-ctl-sm', r.id === value ? 'border-pri bg-pri-s text-pri-ink' : 'border-bd bg-s1 text-t2')}
        >
          <IsoNode>{r.he}</IsoNode>
        </button>
      ))}
    </div>
  );
}

export function Meter({ title, value, caption, children, label }: { title: string; value: number; caption: string; children?: ReactNode; label: string }) {
  return (
    <Panel>
      <div className="flex items-center gap-3">
        <ProgressRing value={value} label={label} />
        <div className="grid min-w-0 gap-0.5">
          <h3 className="text-md font-semibold">
            <IsoNode>{title}</IsoNode>
          </h3>
          <p className="text-sm text-t2">
            <IsoNode>{caption}</IsoNode>
          </p>
        </div>
      </div>
      {children}
    </Panel>
  );
}

export function SkillBars({ readiness, limit }: { readiness: Readiness; limit?: number }) {
  const items = [...readiness.items].sort((a, b) => b.loss - a.loss || a.skill.he.localeCompare(b.skill.he)).slice(0, limit ?? readiness.items.length);
  return (
    <ul className="m-0 grid list-none gap-2.5 p-0">
      {items.map((i) => (
        <li key={i.skill.id} className="grid gap-1">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="min-w-0 font-semibold">
              <IsoNode>{i.skill.he}</IsoNode>
            </span>
            <span className="shrink-0 text-t2">
              {LEVEL_HE[i.level]} · נדרש {LEVEL_HE[i.required]}
            </span>
          </div>
          <ProgressBar value={i.met * 100} label={`${i.skill.he}: ${LEVEL_HE[i.level]}, נדרש ${LEVEL_HE[i.required]}`} />
        </li>
      ))}
    </ul>
  );
}

/** Skills at any level, with a thin bar for the way to the next level: the mastery meter's body. */
export function MasteryList({ skills, xp, levels }: { skills: SkillDef[]; xp: Record<string, number>; levels: Record<string, number> }) {
  const shown = skills.filter((s) => (xp[s.id] ?? 0) > 0);
  if (shown.length === 0) return <p className="text-sm text-t2">עוד אין מיומנויות. כל שיעור שתשלימו ותשובה נכונה בחידון מוסיפים נקודות.</p>;
  return (
    <ul className="m-0 grid list-none gap-2 p-0">
      {shown
        .sort((a, b) => (xp[b.id] ?? 0) - (xp[a.id] ?? 0))
        .map((s) => (
          <li key={s.id} className="grid gap-1">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="min-w-0 font-semibold">
                <IsoNode>{s.he}</IsoNode>
              </span>
              <span className="shrink-0 text-t2">{LEVEL_HE[levels[s.id] ?? 0]}</span>
            </div>
            <ProgressBar value={levelProgress(xp[s.id] ?? 0) * 100} label={`${s.he}: ${LEVEL_HE[levels[s.id] ?? 0]}`} />
          </li>
        ))}
    </ul>
  );
}

export function MissingList({ role, readiness }: { role: RoleDef; readiness: Readiness }) {
  const target = role.target ?? 80;
  if (readiness.percent >= target) {
    return (
      <p className="flex items-center gap-2 text-sm font-semibold text-ok-ink">
        <Trophy className="size-4" aria-hidden="true" />
        עברתם את יעד המוכנות ({target}%) לתפקיד הזה.
      </p>
    );
  }
  const { steps, reachable, percentAfter } = missingToTarget(role, readiness, target);
  return (
    <div className="grid gap-2">
      <h4 className="text-sm font-semibold">מה חסר כדי להגיע ל-{target}%</h4>
      <ol className="m-0 grid list-none gap-1.5 p-0">
        {steps.slice(0, 6).map((s) => (
          <li key={s.skill.id} className="flex items-center justify-between gap-2 rounded-md bg-s2 px-3 py-2 text-sm">
            <span className="min-w-0">
              <IsoNode>{s.skill.he}</IsoNode>: מ{LEVEL_HE[s.from]} ל{LEVEL_HE[s.to]}
            </span>
            <Badge tone="brand">+{s.gain}%</Badge>
          </li>
        ))}
      </ol>
      {!reachable && <p className="text-sm text-t2">גם אחרי כל הצעדים האלה תישארו מתחת ליעד: חלק מהמודולים של התפקיד עוד לא נבנו.</p>}
      {reachable && steps.length > 6 && <p className="text-sm text-t2">ועוד {steps.length - 6} צעדים. אחרי כולם: {percentAfter}%.</p>}
    </div>
  );
}

export function WeeklyChart({ weeks, goalMinutes }: { weeks: WeeklyRow[]; goalMinutes: number }) {
  const max = Math.max(goalMinutes, ...weeks.map((w) => w.minutes), 1);
  return (
    <div className="grid gap-2">
      <ul className="m-0 grid h-28 list-none grid-flow-col auto-cols-fr items-end gap-1.5 p-0" aria-label="דקות לימוד בשמונה השבועות האחרונים">
        {weeks.map((w, i) => (
          <li key={w.week_start} className="grid h-full min-w-0 items-end gap-1" title={`${w.minutes} דקות`}>
            <span className="sr-only">
              שבוע {w.week_start}: {w.minutes} דקות
            </span>
            <i
              aria-hidden="true"
              className={cn('block min-h-0.5 w-full rounded-sm', i === weeks.length - 1 ? 'bg-pri' : 'bg-pri-s')}
              style={{ height: `${Math.max(2, (w.minutes / max) * 100)}%` }}
            />
          </li>
        ))}
      </ul>
      <p className="text-xs text-t2">השבוע האחרון מסומן בצבע מלא. יעד שבועי: {goalMinutes} דקות.</p>
    </div>
  );
}

export function StreakBadge({ days, best }: { days: number; best: number }) {
  return (
    <div className="flex items-center gap-3">
      <span aria-hidden="true" className={cn('grid size-11 place-items-center rounded-md', days > 0 ? 'bg-warn-s text-warn' : 'bg-s2 text-t2')}>
        <Flame className="size-5" />
      </span>
      <div className="grid">
        <b className="text-xl font-semibold leading-tight">
          <Ltr>{days}</Ltr> ימים ברצף
        </b>
        <span className="text-sm text-t2">השיא שלכם: {best}</span>
      </div>
    </div>
  );
}

export function WeakList({ spots, names, action }: { spots: WeakRow[]; names: Map<string, { he: string }>; action?: ReactNode }) {
  if (spots.length === 0) return <p className="text-sm text-t2">אין נקודות חולשה פתוחות. טעות בחידון או בחזרה תופיע כאן, ונסגרת אחרי 3 תשובות נכונות בימים שונים.</p>;
  return (
    <div className="grid gap-2">
      <ol className="m-0 grid list-none gap-2 p-0">
        {spots.map((w) => (
          <li key={`${w.skill}/${w.term}`} className="grid gap-0.5 rounded-md border border-bd bg-s1 px-3 py-2.5">
            <b className="text-sm">
              <IsoNode>{w.term ? (names.get(w.term)?.he ?? w.term) : w.skill}</IsoNode>
            </b>
            <span className="text-sm text-t2">
              <IsoNode>{weakReasonHe(w)}</IsoNode>
            </span>
          </li>
        ))}
      </ol>
      {action}
    </div>
  );
}

export function AchievementGrid({ items }: { items: AchievementState[] }) {
  return (
    <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))] gap-2 p-0">
      {items.map((a) => (
        <li key={a.def.id} className={cn('grid gap-1 rounded-lg border p-3', a.done ? 'border-pri bg-pri-s' : 'border-dashed border-bd bg-s1')}>
          <div className="flex items-center gap-2 text-sm font-semibold">
            {a.done ? <Trophy className="size-4 text-pri-ink" aria-hidden="true" /> : <Lock className="size-4 text-t2" aria-hidden="true" />}
            <IsoNode>{a.def.title}</IsoNode>
            <span className="sr-only">{a.done ? 'הושג' : 'עוד לא הושג'}</span>
          </div>
          <span className="text-xs text-t2">
            <IsoNode>{a.def.hint}</IsoNode>
          </span>
          {!a.done && <ProgressBar value={(a.value / a.goal) * 100} label={`${a.def.title}: ${a.value} מתוך ${a.goal}`} />}
        </li>
      ))}
    </ul>
  );
}

/** Shown to a visitor who is not signed in: what an account adds. Nothing is hidden or locked, it is a hint. */
export function SignInNotice() {
  return (
    <div role="note" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-bd bg-warn-s px-3.5 py-3 text-sm">
      <span className="min-w-0 flex-1 basis-60">
        <IsoNode>ההתקדמות נשמרת רק בדפדפן הזה. התחברו כדי להמשיך מאיפה שעצרתם בכל מכשיר, ולקבל חזרות מרווחות ונקודות חולשה.</IsoNode>
      </span>
      <span className="flex gap-2">
        <AppLink to="/login" className="no-underline">
          <Button size="sm" tabIndex={-1}>
            התחברות
          </Button>
        </AppLink>
        <AppLink to="/signup" className="no-underline">
          <Button size="sm" variant="secondary" tabIndex={-1}>
            הרשמה
          </Button>
        </AppLink>
      </span>
    </div>
  );
}

export function GoalLine({ minutes, lessons, problems, goal }: { minutes: number; lessons: number; problems: number; goal: number }) {
  const ratio = Math.min(100, Math.round((minutes / goal) * 100));
  return (
    <div className="grid gap-2">
      <div className="flex items-center gap-2 text-sm">
        <Target className="size-4 text-pri-ink" aria-hidden="true" />
        <span>
          השבוע: {minutes} מתוך {goal} דקות · {lessons} שיעורים · {problems} בעיות
        </span>
      </div>
      <ProgressBar value={ratio} label={`יעד שבועי: ${ratio}%`} />
    </div>
  );
}

export function PillRow({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}
export { Chip };
