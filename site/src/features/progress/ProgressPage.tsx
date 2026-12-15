import { useMemo } from 'react';
import { ChartNoAxesColumn, RefreshCw } from 'lucide-react';
import { AppLink, Button, EmptyState, IsoNode, SkeletonBlock, StatTile } from '@/ui';
import { useAuth } from '@/platform/auth/store';
import { AreaPage, PROGRESS_NAV, Panel, Section } from './Frame';
import { ContinueCard } from './ContinueCard';
import { useIndex, useRoleChoice, useRoles, useTerms } from './hooks';
import { useProgressData } from './lib/data';
import { projectReadability, modulesDone } from './lib/readability';
import { averageLevel, roleReadiness } from './lib/readiness';
import { dueCards, boxCounts, BOX_NAMES_HE } from './lib/srs';
import { evaluateAchievements } from './lib/achievements';
import { lastWeeks, isSummaryTime, weekGoal } from './lib/summary';
import { topWeakSpots } from './lib/weak';
import { useMockCount } from './lib/mock';
import {
  AchievementGrid,
  GoalLine,
  MasteryList,
  Meter,
  MissingList,
  RolePicker,
  SignInNotice,
  SkillBars,
  StreakBadge,
  WeakList,
  WeeklyChart,
  WEEK_GOAL_MINUTES,
} from './parts';

export default function ProgressPage() {
  const auth = useAuth();
  const data = useProgressData();
  const roles = useRoles();
  const index = useIndex();
  const mocks = useMockCount();
  const [roleId, setRoleId] = useRoleChoice();
  const now = useMemo(() => new Date(), []);
  const spots = useMemo(() => topWeakSpots(data.weak, 5), [data.weak]);
  const names = useTerms(spots.map((s) => s.term).filter(Boolean));

  const ready = roles.status === 'ready' && index.status === 'ready' && data.status !== 'loading';
  const body = (() => {
    if (roles.status === 'error' || index.status === 'error' || data.status === 'error') {
      return (
        <EmptyState
          icon={<ChartNoAxesColumn />}
          title="לא הצלחנו לטעון את ההתקדמות"
          hint="בדקו את החיבור ונסו שוב."
          action={<Button onClick={() => data.refresh()} icon={<RefreshCw className="size-4" aria-hidden="true" />}>נסה שוב</Button>}
        />
      );
    }
    if (!ready || roles.status !== 'ready' || index.status !== 'ready') return <SkeletonBlock lines={8} />;

    const { skills, roles: roleList } = roles.data;
    const role = roleList.find((r) => r.id === roleId) ?? roleList[0]!;
    const readiness = roleReadiness(role, skills, data.levels);
    const readable = projectReadability(index.data.lessons, data.results);
    const due = dueCards(data.srs, now);
    const boxes = boxCounts(data.srs);
    const goal = weekGoal(data.weekly, WEEK_GOAL_MINUTES, now);
    const weeks = lastWeeks(data.weekly, now, 8);
    const done = modulesDone(index.data.lessons, data.results);
    const ach = evaluateAchievements({
      lessons: data.lessons,
      problems: data.problems,
      minutes: data.minutes,
      streakBest: Math.max(data.streakBest, data.streak),
      modulesDone: done.length,
      box5Cards: data.srs.filter((c) => c.box === 5).length,
      reviews: data.srs.reduce((s, c) => s + c.reviews, 0),
      weakClosed: data.weak.filter((w) => w.status === 'closed').length,
      maxSkillLevel: Math.max(0, ...Object.values(data.levels)),
      roleReady: readiness.percent >= (role.target ?? 80),
      mockDone: mocks,
    });
    const mastery = averageLevel(data.levels, skills.filter((s) => (data.xp[s.id] ?? 0) > 0));

    return (
      <>
        {auth.status === 'anon' && <SignInNotice />}
        <ContinueCard />

        <section aria-label="המדדים שלי" className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-3">
          <Meter
            title="קריאוּת הפרויקט"
            value={readable.percent}
            label={`קריאות הפרויקט: ${readable.percent}%`}
            caption={`${readable.filesDone} מתוך ${readable.filesTotal} קבצים. קובץ נספר כשסיימתם שיעור שקושר אליו וענית נכון על רוב החידון.`}
          />
          <Meter
            title="שליטה במיומנויות"
            value={Math.round((mastery / 4) * 100)}
            label={`שליטה ממוצעת: ${Math.round((mastery / 4) * 100)}%`}
            caption="ממוצע הרמות במיומנויות שהתחלתם, מ-נחשפתי עד מלמד."
          />
          <Meter
            title={`מוכנות: ${role.he}`}
            value={readiness.percent}
            label={`מוכנות לתפקיד ${role.he}: ${readiness.percent}%`}
            caption={`היעד הוא ${role.target ?? 80}%. לפי חשיבות המודולים לתפקיד.`}
          />
        </section>

        <Section id="role" title="התפקיד שאני מכוון אליו" hint={role.summary}>
          <RolePicker roles={roleList} value={role.id} onChange={setRoleId} />
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2">
            <Panel>
              <h3 className="text-md font-semibold">המיומנויות שהתפקיד דורש</h3>
              <SkillBars readiness={readiness} limit={8} />
            </Panel>
            <Panel>
              <MissingList role={role} readiness={readiness} />
              <AppLink to="/interview" className="text-sm font-semibold text-pri-ink">
                לחדר הראיונות של התפקיד
              </AppLink>
            </Panel>
          </div>
        </Section>

        <Section id="mastery" title="רמת השליטה לפי מיומנות">
          <Panel>
            <MasteryList skills={skills} xp={data.xp} levels={data.levels} />
          </Panel>
        </Section>

        <Section id="rhythm" title="קצב לימוד">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2">
            <Panel>
              <StreakBadge days={data.streak} best={Math.max(data.streakBest, data.streak)} />
              <GoalLine minutes={goal.minutes} lessons={goal.lessons} problems={goal.problems} goal={WEEK_GOAL_MINUTES} />
            </Panel>
            <Panel>
              <WeeklyChart weeks={weeks} goalMinutes={WEEK_GOAL_MINUTES} />
            </Panel>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile value={data.lessons} label="שיעורים שהושלמו" />
            <StatTile value={data.problems} label="בעיות שנפתרו" />
            <StatTile value={Math.round(data.minutes / 60)} label="שעות לימוד" />
            <StatTile value={data.points} label="נקודות" />
          </div>
        </Section>

        {isSummaryTime(now) && (
          <Panel className="border-pri bg-pri-s">
            <h2 className="text-lg font-semibold">סיכום השבוע</h2>
            <p className="text-sm">
              <IsoNode>
                {`למדתם ${goal.minutes} דקות, השלמתם ${goal.lessons} שיעורים ופתרתם ${goal.problems} בעיות. הרצף: ${data.streak} ימים.`}
                {spots[0] ? ` הנקודה החלשה ביותר: ${names.get(spots[0].term)?.he ?? (spots[0].term || spots[0].skill)}.` : ''}
              </IsoNode>
            </p>
          </Panel>
        )}

        <Section id="review" title="חזרות מרווחות" hint="כל קלף חוזר אחרי יום, יומיים, 4, 8 ו-16 ימים. טעות מחזירה אותו לתחילת הדרך.">
          {data.source === 'local' ? (
            <p className="text-sm text-t2">חזרות מרווחות נשמרות בחשבון. התחברו כדי להתחיל.</p>
          ) : (
            <Panel>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <b className="text-md">{due.length === 0 ? 'אין חזרות ממתינות עכשיו' : `${due.length} חזרות ממתינות`}</b>
                <AppLink to="/progress/review" className="no-underline">
                  <Button tabIndex={-1} disabled={due.length === 0 && data.srs.length === 0}>
                    {due.length === 0 ? 'לדף החזרות' : 'התחל חזרה'}
                  </Button>
                </AppLink>
              </div>
              <ul className="m-0 grid list-none grid-cols-5 gap-1.5 p-0 text-center text-xs text-t2" aria-label="קלפים בכל קופסה">
                {boxes.map((n, i) => (
                  <li key={BOX_NAMES_HE[i]} className="grid gap-0.5 rounded-md bg-s2 px-1 py-2">
                    <b className="text-md text-t1">{n}</b>
                    <span>קופסה {i + 1}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </Section>

        <Section id="weak" title="נקודות חולשה" hint="עד חמש הנקודות שהכי כדאי לתרגל עכשיו. כל אחת נסגרת אחרי 3 תשובות נכונות בימים שונים.">
          <WeakList
            spots={spots}
            names={names}
            action={
              spots.length > 0 && (
                <AppLink to="/progress/weak" className="no-underline">
                  <Button tabIndex={-1}>תרגול של 10 שאלות</Button>
                </AppLink>
              )
            }
          />
        </Section>

        <Section id="ach" title="הישגים">
          <AchievementGrid items={ach} />
        </Section>
      </>
    );
  })();

  return (
    <AreaPage title="ההתקדמות שלי" lead="איפה אתם עומדים בפרויקט, במיומנויות ובדרך לתפקיד שבחרתם." nav={PROGRESS_NAV} navLabel="דפי ההתקדמות">
      {body}
    </AreaPage>
  );
}
