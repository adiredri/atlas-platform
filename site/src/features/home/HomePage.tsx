import { useMemo } from 'react';
import { AppLink, Button, IsoNode, StatTile, cn } from '@/ui';
import { AREAS } from '@/app/areas';
import { useAuth } from '@/platform/auth/store';
import { content } from '@/features/lesson/content';
import { useAsync } from '@/features/lesson/hooks';
import { ContinueCard } from '@/features/progress/ContinueCard';
import { useIndex, useRoleChoice, useRoles } from '@/features/progress/hooks';
import { useProgressData } from '@/features/progress/lib/data';
import { roleReadiness } from '@/features/progress/lib/readiness';
import { dueCards } from '@/features/progress/lib/srs';
import { SignInNotice } from '@/features/progress/parts';
import { Reveal } from './Reveal';

/** What each area holds, from the built content (nothing is shown until the manifest arrives). */
function useAreaCounts(): Record<string, string> {
  const res = useAsync(() => content.manifest(), 'manifest');
  return useMemo(() => {
    if (res.status !== 'ready') return {};
    const a = res.data.areas;
    const n = (area: string) => a[area]?.count ?? 0;
    const out: Record<string, string> = {};
    if (n('path')) out.path = `${n('path')} שיעורים`;
    if (n('problems')) out.arena = `${n('problems')} בעיות`;
    if (n('glossary')) out.library = `${n('glossary')} מונחים`;
    if (n('interview')) out.interview = `${n('interview')} שאלות`;
    return out;
  }, [res]);
}

/** Which areas get a large tile in the bento grid (two columns wide on desktop). */
const WIDE = new Set(['path', 'arena']);

export default function HomePage() {
  const areas = AREAS.filter((a) => a.id !== 'home');
  const counts = useAreaCounts();
  const auth = useAuth();
  const data = useProgressData();
  const roles = useRoles();
  const index = useIndex();
  const [roleId] = useRoleChoice();
  const now = useMemo(() => new Date(), []);

  const role = roles.status === 'ready' ? (roles.data.roles.find((r) => r.id === roleId) ?? roles.data.roles[0]) : undefined;
  const readiness = role && roles.status === 'ready' ? roleReadiness(role, roles.data.skills, data.levels).percent : null;
  const totalLessons = index.status === 'ready' ? index.data.lessons.length : 0;
  const due = dueCards(data.srs, now).length;
  const stats = [
    { value: data.status === 'loading' ? '–' : data.streak, label: 'ימים ברצף', hint: data.streakBest > data.streak ? `השיא: ${data.streakBest}` : undefined },
    { value: data.status === 'loading' ? '–' : totalLessons ? `${data.lessons}/${totalLessons}` : data.lessons, label: 'שיעורים שהושלמו' },
    { value: data.status === 'loading' ? '–' : data.problems, label: 'בעיות שנפתרו' },
    { value: readiness === null ? '–' : `${readiness}%`, label: role ? `מוכנות לתפקיד: ${role.he}` : 'מוכנות לתפקיד' },
  ];
  return (
    <div className="grid gap-8 lg:gap-10">
      <section aria-labelledby="home-title" className="grid gap-4 pt-2 lg:pt-6">
        <h1 id="home-title" className="text-display font-display tracking-display [text-wrap:balance]">
          ממשיכים מ<em className="bg-grad bg-clip-text pe-1 text-transparent not-italic">איפה שעצרת</em>
        </h1>
        <p className="max-w-prose text-md text-t2">
          <IsoNode>אטלס הדאטה מלמד את כל עולם הנתונים על גבי פרויקט אמיתי: עמלות סוכני ביטוח, מהקליטה ועד הדשבורד.</IsoNode>
        </p>
        {auth.status === 'anon' && <SignInNotice />}
      </section>

      <Reveal>
        <section aria-label="המשך מאיפה שעצרת" className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <ContinueCard />
          <div className="grid content-center gap-2 rounded-xl border border-bd bg-s1 p-4 lg:p-5">
            <h2 className="text-md font-semibold">חזרות מרווחות</h2>
            {auth.status !== 'authed' ? (
              <p className="text-sm text-t2">חזרות נשמרות בחשבון: מושגים ושאלות שחוזרים בדיוק כשצריך.</p>
            ) : due > 0 ? (
              <>
                <p className="text-sm text-t2">{due === 1 ? 'חזרה אחת ממתינה' : `${due} חזרות ממתינות`}. כמה דקות עכשיו שומרות את מה שלמדתם.</p>
                <AppLink to="/progress/review" className="no-underline">
                  <Button tabIndex={-1} variant="secondary">
                    התחל חזרה
                  </Button>
                </AppLink>
              </>
            ) : (
              <p className="text-sm text-t2">אין חזרות ממתינות. שיעור שתסיימו יוסיף קלפים.</p>
            )}
          </div>
        </section>
      </Reveal>

      <Reveal>
        <section aria-label="סיכום" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {stats.map((s) => (
            <StatTile key={s.label} {...s} />
          ))}
        </section>
      </Reveal>

      <section aria-labelledby="areas-title" className="grid gap-3">
        <h2 id="areas-title" className="text-xl font-semibold">
          כל האזורים
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
          {areas.map((a) => (
            <Reveal key={a.id} className={cn(WIDE.has(a.id) && 'lg:col-span-2')}>
              <AppLink
                to={a.path}
                className={cn(
                  'motion-state flex h-full flex-col gap-3 rounded-xl border border-bd bg-s1 p-4 text-t1 no-underline transition-[transform,box-shadow] hover:-translate-y-(--lift) hover:shadow-1 lg:p-5',
                  WIDE.has(a.id) && 'lg:min-h-48',
                )}
              >
                <span aria-hidden="true" className="grid size-11 place-items-center rounded-md bg-pri-s text-pri-ink [&_svg]:size-5.5">
                  {a.icon}
                </span>
                <span className="grid gap-1">
                  <span className="text-lg font-semibold">{a.label}</span>
                  <span className="text-sm text-t2">
                    <IsoNode>{a.blurb}</IsoNode>
                  </span>
                </span>
                <span className="mt-auto text-sm font-semibold text-pri-ink">{counts[a.id] ?? ''}</span>
              </AppLink>
            </Reveal>
          ))}
        </div>
      </section>
    </div>
  );
}
