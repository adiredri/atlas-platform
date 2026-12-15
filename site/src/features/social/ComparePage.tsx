import { useMemo } from 'react';
import { Lightbulb, MessageCircle, Swords } from 'lucide-react';
import { AppLink, Button, EmptyState, IsoNode, SkeletonBlock } from '@/ui';
import type { Params } from '@/app/router';
import { useIndex, useRoleChoice, useRoles } from '@/features/progress/hooks';
import { loadTermNames } from '@/features/arena/content';
import { loadMyDetails, loadPersonData } from './api';
import { Radar, PaceChart } from './Charts';
import { Avatar, Panel, PersonLine, Section, SocialPage } from './Frame';
import { useFriends, useQuery } from './hooks';
import { buildInsights, headToHead, radarSkills, type PersonView } from './lib/compare';
import { displayName } from './lib/friends';
import { buildView } from './lib/view';
import { useProblems } from './names';

/** `/friends/compare`: pick a friend. `/friends/compare/:username`: the head-to-head screen. */
export default function ComparePage({ params }: { params: Params }) {
  const f = useFriends();
  const username = params.username?.toLowerCase();
  const friend = username ? [...f.people.values()].find((p) => p.username === username && f.lists.friends.includes(p.id)) : undefined;
  return (
    <SocialPage title="ראש בראש" lead="שני פרופילים זה לצד זה: קריאות הפרויקט, מוכנות לתפקיד, רצף ודקות, מפת מיומנויות ושמונה שבועות של קצב. הכול מחושב מהנתונים, בלי AI.">
      {f.status === 'loading' ? (
        <SkeletonBlock lines={6} />
      ) : !username ? (
        <Picker f={f} />
      ) : !friend ? (
        <EmptyState icon={<Swords />} title="החבר הזה לא ברשימה שלך" hint="אפשר להשוות רק עם חבר שאישר את הבקשה." action={<AppLink to="/friends/compare" className="text-sm font-semibold">לבחירת חבר</AppLink>} />
      ) : (
        <Duel friendId={friend.id} />
      )}
    </SocialPage>
  );
}

function Picker({ f }: { f: ReturnType<typeof useFriends> }) {
  if (f.lists.friends.length === 0) return <EmptyState icon={<Swords />} title="ההשוואה דורשת חבר" hint="הוסיפו חבר, ואחרי שיאשר תוכלו לראות את הקצב שלכם זה לצד זה." action={<AppLink to="/friends" className="text-sm font-semibold">להוספת חבר</AppLink>} />;
  return (
    <Section id="pick" title="מול מי משווים?">
      <ul className="m-0 grid list-none gap-2 p-0">
        {f.lists.friends.map((id) => {
          const p = f.people.get(id);
          return (
            <li key={id}>
              <AppLink to={`/friends/compare/${p?.username ?? ''}`} className="block no-underline">
                <Panel>
                  <PersonLine person={p} />
                </Panel>
              </AppLink>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

const pct = (v: number | null) => (v === null ? '—' : `${v}%`);

function Duel({ friendId }: { friendId: string }) {
  const f = useFriends();
  const roles = useRoles();
  const index = useIndex();
  const [roleId] = useRoleChoice();
  const { problems } = useProblems();
  const friend = f.people.get(friendId);
  const tier = f.visibility.get(friendId);
  const me = f.me ?? '';
  const q = useQuery(`duel:${me}:${friendId}`, async () => {
    const [mine, theirs, details, names] = await Promise.all([loadPersonData(me), loadPersonData(friendId), loadMyDetails(me), loadTermNames().catch(() => ({}) as Record<string, string>)]);
    return { mine, theirs, goal: details?.weekly_goal_minutes ?? 90, names };
  });

  const ready = q.status === 'ready' && roles.status === 'ready' && index.status === 'ready';
  const views = useMemo(() => {
    if (!(q.status === 'ready' && roles.status === 'ready' && index.status === 'ready')) return null;
    const now = new Date();
    const role = roles.data.roles.find((r) => r.id === roleId) ?? roles.data.roles[0] ?? null;
    const common = { lessons: index.data.lessons, skills: roles.data.skills, role, now };
    const mine = buildView({ id: me, name: 'אני', isMe: true, data: q.value.mine, tier: 'all', ...common });
    const theirs = buildView({ id: friendId, name: displayName(friend), isMe: false, data: q.value.theirs, tier: tier === 'all' ? 'all' : 'summary', ...common });
    return { mine, theirs, role, now };
  }, [q, roles, index, roleId, me, friendId, friend, tier]);

  if (!tier) return <EmptyState icon={<Swords />} title={`${displayName(friend)} בחר פרטיות ״פרטי״`} hint="אי אפשר להשוות עם מי שלא משתף. אם תרצו, בקשו ממנו לשנות את הפרטיות בדף ״אני״ לסיכום או להכול." />;
  if (q.status === 'failed' || roles.status === 'error' || index.status === 'error') return <EmptyState icon={<Swords />} title="לא הצלחנו לטעון את ההשוואה" action={<Button onClick={q.status === 'failed' ? q.reload : undefined}>נסה שוב</Button>} />;
  if (!ready || !views || q.status !== 'ready' || roles.status !== 'ready') return <SkeletonBlock lines={8} />;

  const { mine, theirs, role, now } = views;
  const axes = radarSkills(mine, theirs, roles.data.skills);
  const insights = buildInsights(mine, theirs, { skills: roles.data.skills, goalMinutes: q.value.goal, now, termNames: q.value.names });
  const h2h = mine.attempts && theirs.attempts ? headToHead(mine.attempts, theirs.attempts) : null;
  const title = (id: string) => problems.find((p) => p.id === id)?.title ?? id;
  const weekMinutes = (v: PersonView) => v.weeks[v.weeks.length - 1]?.minutes ?? 0;
  const rows: Array<{ label: string; a: number | null; b: number | null; fmt?: (n: number | null) => string }> = [
    { label: 'קריאות הפרויקט', a: mine.readability, b: theirs.readability, fmt: pct },
    { label: `מוכנות: ${role?.he ?? 'לתפקיד'}`, a: mine.readiness, b: theirs.readiness, fmt: pct },
    { label: 'ימים ברצף', a: mine.streak, b: theirs.streak },
    { label: 'דקות השבוע', a: weekMinutes(mine), b: weekMinutes(theirs) },
    { label: 'שיעורים', a: mine.lessons, b: theirs.lessons },
    { label: 'שאלות שנפתרו', a: mine.problems, b: theirs.problems },
    { label: 'נקודות', a: mine.points, b: theirs.points },
  ];

  return (
    <>
      <Panel className="grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center">
        <span className="flex min-w-0 items-center justify-center gap-2">
          <Avatar person={undefined} />
          <b>אני</b>
        </span>
        <Swords className="size-5 text-t2" aria-label="מול" role="img" />
        <span className="flex min-w-0 items-center justify-center gap-2">
          <Avatar person={friend} />
          <b className="truncate">
            <IsoNode>{theirs.name}</IsoNode>
          </b>
        </span>
      </Panel>
      {tier === 'summary' && (
        <Panel role="note">
          <b>סיכום בלבד</b>
          <span className="text-sm text-t2">{theirs.name} בחר לשתף סיכום. חלק מהמדדים והשוואת השאלות מוסתרים, והמסד לא מוסר אותם.</span>
        </Panel>
      )}

      <Section id="numbers" title="במספרים">
        <table className="w-full border-collapse text-base">
          <caption className="sr-only">השוואת מדדים בין אני לבין {theirs.name}</caption>
          <thead>
            <tr className="text-sm text-t2">
              <th scope="col" className="p-2 text-start font-semibold">מדד</th>
              <th scope="col" className="p-2 text-center font-semibold">אני</th>
              <th scope="col" className="p-2 text-center font-semibold">{theirs.name}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const lead = r.a !== null && r.b !== null && r.a !== r.b ? (r.a > r.b ? 'a' : 'b') : null;
              const show = (n: number | null) => (r.fmt ? r.fmt(n) : n === null ? '—' : String(n));
              return (
                <tr key={r.label} className="border-t border-bd">
                  <th scope="row" className="p-2 text-start font-normal">{r.label}</th>
                  <td className="p-2 text-center">
                    <b className={lead === 'a' ? 'text-ok-ink' : ''}>{show(r.a)}</b>
                    {lead === 'a' && <span className="sr-only"> מוביל</span>}
                    {lead === 'a' && <span aria-hidden="true"> ▲</span>}
                  </td>
                  <td className="p-2 text-center">
                    <b className={lead === 'b' ? 'text-ok-ink' : ''}>{show(r.b)}</b>
                    {lead === 'b' && <span className="sr-only"> מוביל</span>}
                    {lead === 'b' && <span aria-hidden="true"> ▲</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Section>

      <Section id="insights" title="מה אפשר להבין מזה" hint="משפטים שנכתבים אוטומטית מהמספרים למעלה.">
        <ul className="m-0 grid list-none gap-2 p-0">
          {insights.map((i) => (
            <li key={i.id}>
              <Panel className="grid-cols-[auto_minmax(0,1fr)] items-start">
                <Lightbulb className={i.tone === 'warn' ? 'size-5 text-warn' : i.tone === 'ok' ? 'size-5 text-ok-ink' : 'size-5 text-t2'} aria-hidden="true" />
                <span className="text-base">
                  <IsoNode>{i.text}</IsoNode>
                </span>
              </Panel>
            </li>
          ))}
        </ul>
      </Section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
        <Section id="radar" title="מפת מיומנויות">
          <Radar axes={axes} me={mine} them={theirs} />
        </Section>
        <Section id="pace" title="שמונה שבועות" hint="דקות לימוד בכל שבוע, והקו המקווקו הוא יעד הדקות השבועי שלך.">
          <PaceChart me={mine} them={theirs} goalMinutes={q.value.goal} />
        </Section>
      </div>

      <Section id="h2h" title="אותה שאלה בזירה" hint="שאלות ששניכם ניסיתם: מי פתר, בכמה ניסיונות ובכמה זמן.">
        {h2h === null ? (
          <p className="text-sm text-t2">פירוט השאלות מוצג רק כשהחבר משתף הכול.</p>
        ) : h2h.length === 0 ? (
          <p className="text-sm text-t2">עוד אין שאלה ששניכם ניסיתם. שלחו אתגר כדי להתחיל.</p>
        ) : (
          <ul className="m-0 grid list-none gap-2 p-0">
            {h2h.slice(0, 12).map((r) => (
              <li key={r.problem}>
                <Panel>
                  <AppLink to={`/arena/${r.problem}`} className="font-semibold">
                    <IsoNode>{title(r.problem)}</IsoNode>
                  </AppLink>
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <Attempt label="אני" a={r.me} win={r.winner === 'me'} />
                    <Attempt label={theirs.name} a={r.them} win={r.winner === 'them'} />
                  </div>
                </Panel>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <div className="flex flex-wrap gap-2">
        <AppLink to={`/friends/challenges?to=${friend?.username ?? ''}`} className="no-underline">
          <Button tabIndex={-1} icon={<Swords className="size-4" aria-hidden="true" />}>
            שלחו לו אתגר
          </Button>
        </AppLink>
        <AppLink to={`/friends/chat/${friend?.username ?? ''}`} className="no-underline">
          <Button variant="secondary" tabIndex={-1} icon={<MessageCircle className="size-4" aria-hidden="true" />}>
            צ׳אט
          </Button>
        </AppLink>
      </div>
    </>
  );
}

function Attempt({ label, a, win }: { label: string; a: { attempts: number; passed: boolean; bestMs: number | null }; win: boolean }) {
  return (
    <span className="grid gap-0.5 rounded-md bg-s2 p-2">
      <b className="truncate">
        <IsoNode>{label}</IsoNode>
        {win && <span className="ms-1.5 text-ok-ink">✓ ניצח</span>}
      </b>
      <span>{a.passed ? 'פתר' : 'לא פתר'}</span>
      <span className="text-t2">
        {a.attempts} ניסיונות{a.bestMs !== null && a.passed ? ` · ${(a.bestMs / 1000).toFixed(a.bestMs < 10_000 ? 1 : 0)} שנ׳` : ''}
      </span>
    </span>
  );
}
