import { useEffect, useRef, useState } from 'react';
import { Check, Flag, Play, Swords, Trophy, X } from 'lucide-react';
import { AppLink, Badge, Button, CodePanel, EmptyState, IsoNode, SkeletonBlock, useToast } from '@/ui';
import type { Params } from '@/app/router';
import { answerChallenge, errorText, finishEntry, loadChallenge, loadSolutions, markReady, measureServerOffset } from './api';
import { problemLink } from './challenge';
import { KIND_HE } from './ChallengesPage';
import { Panel, PersonLine, Section, SocialPage } from './Frame';
import { useFriends, usePeople, useQuery, useRealtime } from './hooks';
import { clock, entryOf, outcome, OUTCOME_HE, raceClock, type Outcome } from './lib/race';
import { useProblems } from './names';
import type { ChallengeRow, EntryRow, SolutionRow } from './types';

export default function ChallengePage({ params }: { params: Params }) {
  const id = params.id ?? '';
  const f = useFriends();
  const [tick, setTick] = useState(0);
  useRealtime('challenge_entries', () => setTick((n) => n + 1), `challenge_id=eq.${id}`, f.signedIn && Boolean(id));
  const q = useQuery(`challenge:${id}:${f.me ?? ''}`, () => loadChallenge(id), tick);
  const ids = q.status === 'ready' ? q.value.entries.map((e) => e.user_id) : [];
  const people = usePeople(ids);
  const { problems } = useProblems();
  return (
    <SocialPage title="אתגר" lead="התוצאות מחושבות מהנתונים שנשמרים בשרת, כך ששני הצדדים רואים אותו דבר.">
      {f.status === 'loading' || q.status === 'loading' ? (
        <SkeletonBlock lines={5} />
      ) : q.status === 'failed' ? (
        <EmptyState icon={<Swords />} title="לא הצלחנו לטעון את האתגר" action={<Button onClick={q.reload}>נסה שוב</Button>} />
      ) : !q.value.challenge || !f.me ? (
        <EmptyState icon={<Swords />} title="האתגר לא נמצא" hint="ייתכן שהקישור ישן, או שהאתגר לא נשלח אליך." action={<AppLink to="/friends/challenges" className="text-sm font-semibold">לכל האתגרים</AppLink>} />
      ) : (
        <View ch={q.value.challenge} entries={q.value.entries} me={f.me} people={people} problem={problems.find((p) => p.id === q.value.challenge!.problem_id)} reload={q.reload} />
      )}
    </SocialPage>
  );
}

function useNow(active: boolean, offset: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [active]);
  return now + offset;
}

function View({ ch, entries, me, people, problem, reload }: { ch: ChallengeRow; entries: EntryRow[]; me: string; people: ReturnType<typeof usePeople>; problem: { number: number; title: string; difficulty: string } | undefined; reload: () => void }) {
  const { show } = useToast();
  const mine = entryOf(entries, me);
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void measureServerOffset().then((o) => live && setOffset(o));
    return () => {
      live = false;
    };
  }, []);
  const racing = ch.kind === 'race';
  const now = useNow(racing && entries.every((e) => e.status !== 'declined'), offset);
  const rc = racing ? raceClock(ch, entries, now) : null;
  const out = outcome(ch, entries, now);

  // when a race ends by the clock, close my side so the other screen can show the result too
  const closed = useRef(false);
  useEffect(() => {
    if (rc?.phase === 'over' && mine && mine.status !== 'finished' && !closed.current) {
      closed.current = true;
      void finishEntry(ch.id, me, { passed: false, attempts: mine.attempts, solveMs: null }).then(reload, () => undefined);
    }
  }, [rc?.phase, mine, ch.id, me, reload]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      reload();
    } catch (e) {
      show({ title: errorText(e) });
    } finally {
      setBusy(false);
    }
  };
  const others = entries.filter((e) => e.user_id !== me);
  const label = problem ? `${problem.number}. ${problem.title}` : ch.problem_id;
  const finished = mine?.status === 'finished';

  return (
    <>
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge tone="brand">{KIND_HE[ch.kind]}</Badge>
          {ch.title && ch.kind !== 'weekly' && <span className="text-sm text-t2">{ch.title}</span>}
        </div>
        <h2 className="m-0 text-lg font-semibold">
          <IsoNode>{label}</IsoNode>
        </h2>
        {ch.kind !== 'weekly' && (
          <div className="grid gap-2">
            {entries.map((e) => (
              <div key={e.user_id} className="flex flex-wrap items-center justify-between gap-2">
                <PersonLine person={people.get(e.user_id)} />
                <EntryBadge e={e} />
              </div>
            ))}
          </div>
        )}
      </Panel>

      {mine?.status === 'invited' && (
        <Panel role="status">
          <p className="m-0 text-base">{people.get(ch.created_by ?? '')?.display_name ?? 'חבר'} אתגר אותך{racing ? ' למרוץ' : ''}. מקבלים?</p>
          <div className="flex gap-2">
            <Button icon={<Check className="size-4" aria-hidden="true" />} loading={busy} onClick={() => void run(() => answerChallenge(ch.id, me, true))}>
              מקבל את האתגר
            </Button>
            <Button variant="secondary" icon={<X className="size-4" aria-hidden="true" />} onClick={() => void run(() => answerChallenge(ch.id, me, false))}>
              דוחה
            </Button>
          </div>
        </Panel>
      )}

      {rc && mine?.status === 'accepted' && <RacePanel ch={ch} rc={rc} mine={mine} busy={busy} onReady={() => void run(() => markReady(ch.id, me))} label={label} />}

      {!racing && mine?.status === 'accepted' && (
        <Panel>
          <p className="m-0 text-base">פותרים בזירה, בדיוק כרגיל. כשבדיקת התשובה עוברת, האתגר נסגר אצלך אוטומטית, וכשגם {ch.kind === 'weekly' ? 'חבר' : 'החבר'} מסיים, הפתרונות נפתחים זה לצד זה.</p>
          <div className="flex flex-wrap gap-2">
            <AppLink to={problemLink(ch.problem_id, ch.id)} className="no-underline">
              <Button tabIndex={-1} icon={<Play className="size-4" aria-hidden="true" />}>
                לפתור בזירה
              </Button>
            </AppLink>
            <Button variant="quiet" loading={busy} icon={<Flag className="size-4" aria-hidden="true" />} onClick={() => void run(() => finishEntry(ch.id, me, { passed: false, attempts: mine.attempts, solveMs: null }))}>
              מוותר
            </Button>
          </div>
        </Panel>
      )}

      {ch.kind === 'weekly' ? <WeeklyResults ch={ch} entries={entries} me={me} people={people} finished={finished} /> : out.decided && <Result out={out} me={me} people={people} />}
      {finished && (ch.kind === 'weekly' ? others.some((e) => e.status === 'finished') : out.decided) && <Solutions ch={ch} entries={entries} me={me} people={people} />}
    </>
  );
}

function EntryBadge({ e }: { e: EntryRow }) {
  if (e.status === 'invited') return <Badge>ממתין לתשובה</Badge>;
  if (e.status === 'declined') return <Badge tone="bad">דחה</Badge>;
  if (e.status === 'accepted') return <Badge tone="level">{e.attempts > 0 ? `${e.attempts} ניסיונות` : 'בדרך'}</Badge>;
  return <Badge tone={e.passed ? 'ok' : 'neutral'}>{e.passed ? `פתר · ${e.attempts} ניסיונות${e.solve_ms !== null ? ` · ${clock(e.solve_ms)}` : ''}` : 'לא פתר'}</Badge>;
}

function RacePanel({ ch, rc, mine, busy, onReady, label }: { ch: ChallengeRow; rc: NonNullable<ReturnType<typeof raceClock>>; mine: EntryRow; busy: boolean; onReady: () => void; label: string }) {
  return (
    <Panel role="status">
      {rc.phase === 'invited' && <p className="m-0 text-base">מחכים שהחבר יקבל את האתגר.</p>}
      {rc.phase === 'getting-ready' &&
        (mine.started_at ? (
          <p className="m-0 text-base">אתה מוכן. מחכים שגם החבר ילחץ ״אני מוכן״.</p>
        ) : (
          <>
            <p className="m-0 text-base">כשניכם לוחצים ״אני מוכן״, יש ספירה לאחור של 5 שניות ואז השאלה {ch.time_limit_s ? `נפתחת ל-${Math.round(ch.time_limit_s / 60)} דקות` : 'נפתחת'}.</p>
            <div>
              <Button loading={busy} onClick={onReady} icon={<Play className="size-4" aria-hidden="true" />}>
                אני מוכן
              </Button>
            </div>
          </>
        ))}
      {rc.phase === 'countdown' && (
        <p className="m-0 text-center text-3xl font-bold" aria-live="assertive">
          {Math.ceil(rc.leftMs / 1000)}
        </p>
      )}
      {rc.phase === 'running' && (
        <>
          <p className="m-0 text-center text-3xl font-bold [direction:ltr]" aria-label={rc.endMs ? `נשארו ${clock(rc.leftMs)}` : 'המרוץ רץ'}>
            {rc.endMs ? clock(rc.leftMs) : '···'}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <AppLink to={problemLink(ch.problem_id, ch.id)} className="no-underline">
              <Button tabIndex={-1} icon={<Play className="size-4" aria-hidden="true" />}>
                לשאלה: {label}
              </Button>
            </AppLink>
          </div>
          <p className="m-0 text-center text-sm text-t2">בדיקת תשובה שעוברת את כל הבדיקות סוגרת את המרוץ שלך.</p>
        </>
      )}
      {rc.phase === 'declined' && <p className="m-0 text-base">החבר דחה את המרוץ.</p>}
    </Panel>
  );
}

function Result({ out, me, people }: { out: Outcome; me: string; people: ReturnType<typeof usePeople> }) {
  const who = out.winner ? (out.winner === me ? 'אתה' : (people.get(out.winner)?.display_name ?? 'החבר')) : null;
  return (
    <Panel role="status" className={out.winner === me ? 'border-ok' : ''}>
      <b className="inline-flex items-center gap-1.5 text-md">
        <Trophy className="size-5" aria-hidden="true" />
        {who ? `${who} ניצח${who === 'אתה' ? 'ת' : ''}` : 'אין מנצח'}
      </b>
      <span className="text-sm text-t2">{OUTCOME_HE[out.reason]}</span>
    </Panel>
  );
}

function WeeklyResults({ entries, me, people, finished }: { ch: ChallengeRow; entries: EntryRow[]; me: string; people: ReturnType<typeof usePeople>; finished: boolean }) {
  const rows = [...entries].sort((a, b) => Number(b.passed) - Number(a.passed) || (a.solve_ms ?? Infinity) - (b.solve_ms ?? Infinity));
  return (
    <Section id="weekly-results" title="המשתתפים" hint={finished ? undefined : 'התוצאות של כולם מוצגות אחרי שתסיימו את השאלה.'}>
      <ul className="m-0 grid list-none gap-2 p-0">
        {rows.map((e) => (
          <li key={e.user_id}>
            <Panel className="flex-wrap items-center justify-between sm:grid-cols-[minmax(0,1fr)_auto]">
              <PersonLine person={people.get(e.user_id)} trailing={e.user_id === me ? <Badge tone="brand">אני</Badge> : undefined} />
              {e.user_id === me || finished ? <EntryBadge e={e} /> : <Badge>בדרך</Badge>}
            </Panel>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Solutions({ ch, entries, me, people }: { ch: ChallengeRow; entries: EntryRow[]; me: string; people: ReturnType<typeof usePeople> }) {
  const q = useQuery(`solutions:${ch.id}:${entries.map((e) => e.status).join('')}`, () => loadSolutions(ch.id));
  if (q.status !== 'ready' || q.value.length === 0) return null;
  const rows: SolutionRow[] = [...q.value].sort((a) => (a.user_id === me ? -1 : 1));
  return (
    <Section id="solutions" title="הפתרונות זה לצד זה" hint="נפתחים רק אחרי ששני הצדדים סיימו.">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
        {rows.map((s) => (
          <div key={s.user_id} className="grid min-w-0 gap-2">
            <b>{s.user_id === me ? 'אני' : (people.get(s.user_id)?.display_name ?? 'חבר')}</b>
            <CodePanel filename={s.lang === 'python' ? 'solution.py' : 'query.sql'} value={s.code} lang={s.lang === 'python' ? 'python' : 'sql'} readOnly />
          </div>
        ))}
      </div>
    </Section>
  );
}
