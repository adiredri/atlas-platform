import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { CalendarDays, Flag, Send, Swords, Timer } from 'lucide-react';
import { AppLink, Badge, Button, Chip, EmptyState, SegmentedControl, SkeletonBlock, useToast } from '@/ui';
import { DIFFICULTY_LABEL } from '@/features/arena/problem';
import { createChallenge, ensureWeekly, errorText, joinWeekly, loadChallenges, loadSolvedIds, loadWeakOf } from './api';
import { problemLink } from './challenge';
import { Panel, PersonLine, Section, SocialPage } from './Frame';
import { useFriends, useQuery, useRealtime, type Friends } from './hooks';
import { displayName } from './lib/friends';
import { outcome, RACE_LIMIT_S } from './lib/race';
import { pickWeeklyProblem, sundayOf } from './lib/weekly';
import { useProblems, type ProblemInfo } from './names';
import { ProblemPicker } from './ProblemPicker';
import type { ChallengeRow, EntryRow } from './types';

export const KIND_HE = { send: 'אתגר לחבר', race: 'מרוץ', weekly: 'אתגר השבוע' } as const;

export default function ChallengesPage() {
  const f = useFriends();
  const { problems } = useProblems();
  const [tick, setTick] = useState(0);
  useRealtime('challenge_entries', () => setTick((n) => n + 1), undefined, f.signedIn);
  const q = useQuery(`challenges:${f.me ?? ''}`, loadChallenges, tick);
  return (
    <SocialPage title="אתגרים" lead="לשלוח שאלה מהזירה לחבר, להתחרות עליה בזמן אמת, ולפתור יחד את אתגר השבוע.">
      {f.status === 'loading' || q.status === 'loading' ? (
        <SkeletonBlock lines={6} />
      ) : q.status === 'failed' ? (
        <EmptyState icon={<Swords />} title="לא הצלחנו לטעון את האתגרים" action={<Button onClick={q.reload}>נסה שוב</Button>} />
      ) : (
        <>
          <Weekly f={f} problems={problems} data={q.value} onChanged={q.reload} />
          <Compose f={f} problems={problems} />
          <Lists f={f} problems={problems} data={q.value} />
        </>
      )}
    </SocialPage>
  );
}

function titleOf(problems: ProblemInfo[], id: string) {
  const p = problems.find((x) => x.id === id);
  return p ? `${p.number}. ${p.title}` : id;
}

/* ───────── the weekly challenge ───────── */

function Weekly({ f, problems, data, onChanged }: { f: Friends; problems: ProblemInfo[]; data: { challenges: ChallengeRow[]; entries: EntryRow[] }; onChanged: () => void }) {
  const { show } = useToast();
  const [busy, setBusy] = useState(false);
  const week = sundayOf(new Date());
  const current = data.challenges.find((c) => c.kind === 'weekly' && c.week_start === week);
  const mine = current ? data.entries.find((e) => e.challenge_id === current.id && e.user_id === f.me) : undefined;
  const others = current ? data.entries.filter((e) => e.challenge_id === current.id) : [];
  const open = async () => {
    if (!f.me) return;
    setBusy(true);
    try {
      const ids = [f.me, ...f.lists.friends];
      const [weak, solved] = await Promise.all([loadWeakOf(ids), loadSolvedIds(f.me)]);
      const pick = pickWeeklyProblem(problems, weak, solved);
      if (!pick.problem) {
        show({ title: 'אין עדיין שאלה מתאימה בזירה.' });
        return;
      }
      const id = await ensureWeekly(pick.problem.id);
      await joinWeekly(id).catch(() => undefined);
      onChanged();
    } catch (e) {
      show({ title: errorText(e) });
    } finally {
      setBusy(false);
    }
  };
  const join = async () => {
    if (!current) return;
    setBusy(true);
    try {
      await joinWeekly(current.id);
      onChanged();
    } catch (e) {
      show({ title: errorText(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section id="weekly" title="אתגר השבוע" hint="כל יום ראשון נפתחת שאלה אחת לכולם, מהנושא שבו לרוב הקבוצה יש חולשה. התוצאות בסוף השבוע.">
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-base font-semibold">
            <CalendarDays className="size-5 text-pri-ink" aria-hidden="true" />
            {current ? titleOf(problems, current.problem_id) : 'עוד לא נפתח השבוע'}
          </span>
          {current && mine?.status === 'finished' && <Badge tone={mine.passed ? 'ok' : 'neutral'}>{mine.passed ? 'פתרת' : 'סיימת'}</Badge>}
        </div>
        {current ? (
          <div className="flex flex-wrap gap-2">
            {mine ? (
              <AppLink to={`/friends/challenges/${current.id}`} className="no-underline">
                <Button tabIndex={-1}>לאתגר ולתוצאות ({others.length} משתתפים)</Button>
              </AppLink>
            ) : (
              <Button loading={busy} onClick={() => void join()}>
                מצטרפים
              </Button>
            )}
            {mine && mine.status !== 'finished' && (
              <AppLink to={problemLink(current.problem_id, current.id)} className="no-underline">
                <Button variant="secondary" tabIndex={-1}>
                  לפתור בזירה
                </Button>
              </AppLink>
            )}
          </div>
        ) : (
          <Button loading={busy} onClick={() => void open()} icon={<Flag className="size-4" aria-hidden="true" />}>
            פתיחת אתגר השבוע
          </Button>
        )}
      </Panel>
    </Section>
  );
}

/* ───────── send a challenge ───────── */

function Compose({ f, problems }: { f: Friends; problems: ProblemInfo[] }) {
  const { show } = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const wanted = params.get('to')?.toLowerCase();
  const start = [...f.people.values()].find((p) => p.username === wanted && f.lists.friends.includes(p.id))?.id ?? f.lists.friends[0] ?? '';
  const [friend, setFriend] = useState(start);
  const [problem, setProblem] = useState(params.get('problem') ?? '');
  const [kind, setKind] = useState<'send' | 'race'>('send');
  const [busy, setBusy] = useState(false);
  const chosen = problems.find((p) => p.id === problem);
  const friendId = friend && f.lists.friends.includes(friend) ? friend : start;

  if (f.lists.friends.length === 0) {
    return (
      <Section id="send" title="שליחת אתגר">
        <EmptyState icon={<Send />} title="צריך חבר כדי לשלוח אתגר" action={<AppLink to="/friends" className="text-sm font-semibold">להוספת חבר</AppLink>} />
      </Section>
    );
  }
  const submit = async () => {
    if (!problem || !friendId) return;
    setBusy(true);
    try {
      const id = await createChallenge(friendId, problem, kind, kind === 'race' ? RACE_LIMIT_S[chosen?.difficulty ?? 'medium'] : undefined);
      show({ title: 'האתגר נשלח' });
      navigate(`/friends/challenges/${id}`);
    } catch (e) {
      show({ title: errorText(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section id="send" title="שליחת אתגר" hint="אתגר לחבר: כל אחד פותר לבד, ואחרי ששניכם סיימתם נפתחים הפתרונות זה לצד זה. מרוץ: אותה שאלה לשניכם ברגע אחד, עם שעון, ומי שעובר ראשון את כל הבדיקות מנצח.">
      <Panel>
        <label className="grid gap-1.5 text-sm font-semibold">
          החבר
          <select
            value={friendId}
            onChange={(e) => setFriend(e.target.value)}
            className="h-touch rounded-md border border-bd bg-s2 px-3 text-base font-normal text-t1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pri lg:h-ctl"
          >
            {f.lists.friends.map((id) => (
              <option key={id} value={id}>
                {displayName(f.people.get(id))}
              </option>
            ))}
          </select>
        </label>
        <SegmentedControl
          label="סוג האתגר"
          value={kind}
          onValueChange={(v) => setKind(v as 'send' | 'race')}
          items={[
            { value: 'send', label: 'אתגר לחבר' },
            { value: 'race', label: 'מרוץ' },
          ]}
          className="w-full sm:w-auto"
        />
        {kind === 'race' && chosen && (
          <p className="m-0 flex items-center gap-1.5 text-sm text-t2">
            <Timer className="size-4" aria-hidden="true" />
            הזמן במרוץ: {Math.round(RACE_LIMIT_S[chosen.difficulty] / 60)} דקות ({DIFFICULTY_LABEL[chosen.difficulty]}).
          </p>
        )}
        <ProblemPicker problems={problems} value={problem} onChange={setProblem} />
        <div>
          <Button disabled={!problem || !friendId} loading={busy} icon={<Send className="size-4" aria-hidden="true" />} onClick={() => void submit()}>
            שליחה
          </Button>
        </div>
      </Panel>
    </Section>
  );
}

/* ───────── lists ───────── */

function Lists({ f, problems, data }: { f: Friends; problems: ProblemInfo[]; data: { challenges: ChallengeRow[]; entries: EntryRow[] } }) {
  const [now] = useState(() => Date.now());
  const rows = data.challenges
    .filter((c) => c.kind !== 'weekly')
    .map((c) => {
      const entries = data.entries.filter((e) => e.challenge_id === c.id);
      const mine = entries.find((e) => e.user_id === f.me);
      const other = entries.find((e) => e.user_id !== f.me);
      return { c, entries, mine, other, out: outcome(c, entries, now) };
    });
  const waiting = rows.filter((r) => r.mine?.status === 'invited');
  const active = rows.filter((r) => r.mine?.status !== 'invited' && !r.out.decided);
  const done = rows.filter((r) => r.mine?.status !== 'invited' && r.out.decided);
  const Row = ({ r }: { r: (typeof rows)[number] }) => (
    <li>
      <AppLink to={`/friends/challenges/${r.c.id}`} className="block no-underline">
        <Panel>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <PersonLine person={f.people.get(r.other?.user_id ?? '')} />
            <Chip tone={r.c.kind === 'race' ? 'warn' : 'level'}>{KIND_HE[r.c.kind]}</Chip>
          </div>
          <span className="text-sm text-t1">{titleOf(problems, r.c.problem_id)}</span>
          {r.out.decided && <span className="text-sm font-semibold text-t2">{r.out.winner ? (r.out.winner === f.me ? 'ניצחת' : 'הוא ניצח') : 'ללא מנצח'}</span>}
        </Panel>
      </AppLink>
    </li>
  );
  if (rows.length === 0) return null;
  return (
    <>
      {waiting.length > 0 && (
        <Section id="waiting" title="מחכים לתשובה שלך">
          <ul className="m-0 grid list-none gap-2 p-0">{waiting.map((r) => <Row key={r.c.id} r={r} />)}</ul>
        </Section>
      )}
      {active.length > 0 && (
        <Section id="active" title="בעיצומם">
          <ul className="m-0 grid list-none gap-2 p-0">{active.map((r) => <Row key={r.c.id} r={r} />)}</ul>
        </Section>
      )}
      {done.length > 0 && (
        <Section id="done" title="הסתיימו">
          <ul className="m-0 grid list-none gap-2 p-0">{done.slice(0, 10).map((r) => <Row key={r.c.id} r={r} />)}</ul>
        </Section>
      )}
    </>
  );
}
