import { useMemo, useState } from 'react';
import { Check, Plus, Target, Trash2 } from 'lucide-react';
import { AppLink, Badge, Button, EmptyState, ProgressBar, SkeletonBlock, useToast } from '@/ui';
import { Field } from '@/features/account/fields';
import { useIndex } from '@/features/progress/hooks';
import { acceptGoal, createGoal, deleteGoal, errorText, finishGoal, listGoals, loadPersonData, loadSolvedIds } from './api';
import { Panel, PersonLine, Section, SocialPage } from './Frame';
import { useFriends, useQuery, useRealtime, type Friends } from './hooks';
import { dueLabel, goalProgress } from './lib/goals';
import { displayName } from './lib/friends';
import type { GoalRow } from './types';

const STATUS_HE = { pending: 'מחכה לאישור', active: 'פעיל', done: 'הושלם' } as const;

export default function GoalsPage() {
  const f = useFriends();
  const [tick, setTick] = useState(0);
  useRealtime('notifications', () => setTick((n) => n + 1), undefined, f.signedIn);
  const q = useQuery(`goals:${f.me ?? ''}`, listGoals, tick);
  return (
    <SocialPage title="יעדים משותפים" lead="אתה וחבר מתחייבים יחד, למשל ״מודול 6 עד יום חמישי״, ורואים את ההתקדמות של שניכם.">
      {f.status === 'loading' || q.status === 'loading' ? (
        <SkeletonBlock lines={4} />
      ) : q.status === 'failed' ? (
        <EmptyState icon={<Target />} title="לא הצלחנו לטעון את היעדים" action={<Button onClick={q.reload}>נסה שוב</Button>} />
      ) : (
        <>
          <Create f={f} onCreated={q.reload} />
          <GoalList f={f} goals={q.value} reload={q.reload} />
        </>
      )}
    </SocialPage>
  );
}

function Create({ f, onCreated }: { f: Friends; onCreated: () => void }) {
  const { show } = useToast();
  const index = useIndex();
  const [partner, setPartner] = useState('');
  const [title, setTitle] = useState('');
  const [module, setModule] = useState('');
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState(false);
  const modules = useMemo(() => (index.status === 'ready' ? [...new Set(index.data.lessons.map((l) => l.module))].sort() : []), [index]);
  if (f.lists.friends.length === 0) return <EmptyState icon={<Target />} title="יעד משותף צריך חבר" action={<AppLink to="/friends" className="text-sm font-semibold">להוספת חבר</AppLink>} />;
  const friend = f.lists.friends.includes(partner) ? partner : (f.lists.friends[0] ?? '');
  const submit = async () => {
    setBusy(true);
    try {
      await createGoal({ partner: friend, title: title.trim(), kind: module ? 'module' : 'custom', ref: module || null, due: due || null });
      setTitle('');
      setModule('');
      setDue('');
      show({ title: 'ההצעה נשלחה, והחבר צריך לאשר' });
      onCreated();
    } catch (e) {
      show({ title: errorText(e) });
    } finally {
      setBusy(false);
    }
  };
  const select = 'h-touch w-full rounded-md border border-bd bg-s2 px-3 text-base text-t1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pri lg:h-ctl';
  return (
    <Section id="new" title="יעד חדש">
      <Panel>
        <label className="grid gap-1.5 text-sm font-semibold">
          עם מי
          <select className={select} value={friend} onChange={(e) => setPartner(e.target.value)}>
            {f.lists.friends.map((id) => (
              <option key={id} value={id}>
                {displayName(f.people.get(id))}
              </option>
            ))}
          </select>
        </label>
        <Field label="כותרת (עד 80 תווים)" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="למשל: מודול 6 עד יום חמישי" />
        <label className="grid gap-1.5 text-sm font-semibold">
          מודול למדידה (אופציונלי)
          <select className={select} value={module} onChange={(e) => setModule(e.target.value)}>
            <option value="">בלי מדידה, מסמנים ידנית</option>
            {modules.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <Field label="עד תאריך (אופציונלי)" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        <div>
          <Button disabled={title.trim().length === 0 || !friend} loading={busy} icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => void submit()}>
            הצעת יעד
          </Button>
        </div>
      </Panel>
    </Section>
  );
}

function GoalList({ f, goals, reload }: { f: Friends; goals: GoalRow[]; reload: () => void }) {
  if (goals.length === 0) return null;
  const order = { pending: 0, active: 1, done: 2 } as const;
  const sorted = [...goals].sort((a, b) => order[a.status] - order[b.status] || Date.parse(b.created_at) - Date.parse(a.created_at));
  return (
    <Section id="goals" title="היעדים שלי">
      <ul className="m-0 grid list-none gap-2 p-0">
        {sorted.map((g) => (
          <li key={g.id}>
            <GoalCard g={g} f={f} reload={reload} />
          </li>
        ))}
      </ul>
    </Section>
  );
}

function GoalCard({ g, f, reload }: { g: GoalRow; f: Friends; reload: () => void }) {
  const { show } = useToast();
  const index = useIndex();
  const me = f.me ?? '';
  const otherId = g.created_by === me ? g.partner_id : g.created_by;
  const other = f.people.get(otherId);
  const tier = f.visibility.get(otherId);
  const measured = g.target_kind !== 'custom' && g.status !== 'pending';
  const data = useQuery(`goal-progress:${g.id}:${g.status}`, async () => {
    if (!measured) return null;
    const [mine, theirs, mySolved] = await Promise.all([loadPersonData(me), tier === 'all' ? loadPersonData(otherId) : Promise.resolve(null), loadSolvedIds(me)]);
    const done = (d: { states: Array<{ lesson_id: string; status: string }> }) => new Set(d.states.filter((s) => s.status === 'completed').map((s) => s.lesson_id));
    return {
      mine: { completed: done(mine), solved: mySolved },
      theirs: theirs ? { completed: done(theirs), solved: new Set(theirs.attempts.filter((a) => a.passed).map((a) => a.problem_id)) } : null,
    };
  });
  const progress = data.status === 'ready' && data.value && index.status === 'ready' ? goalProgress(g, index.data.lessons, data.value.mine, data.value.theirs) : null;
  const [busy, setBusy] = useState(false);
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
  const due = dueLabel(g.due_on);
  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <b className="min-w-0 text-base">{g.title}</b>
        <Badge tone={g.status === 'done' ? 'ok' : g.status === 'active' ? 'level' : 'neutral'}>{STATUS_HE[g.status]}</Badge>
      </div>
      <PersonLine person={other} />
      {due && <p className="m-0 text-sm text-t2">עד {due}</p>}
      {progress && progress.percent !== null && (
        <div className="grid gap-1.5">
          <ProgressBar value={progress.percent} label={`ההתקדמות המשותפת: ${progress.percent}%`} />
          <p className="m-0 text-sm text-t2">
            {progress.mine && `אני: ${progress.mine.done}/${progress.mine.total}`}
            {progress.theirs ? ` · ${displayName(other)}: ${progress.theirs.done}/${progress.theirs.total}` : ' · ההתקדמות של החבר מוסתרת בפרטיות שלו'}
          </p>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {g.status === 'pending' && g.partner_id === me && (
          <Button size="sm" loading={busy} icon={<Check className="size-4" aria-hidden="true" />} onClick={() => void run(() => acceptGoal(g.id))}>
            מאשר את היעד
          </Button>
        )}
        {g.status === 'pending' && g.created_by === me && <span className="text-sm text-t2">מחכה שהחבר יאשר.</span>}
        {g.status === 'active' && (
          <Button size="sm" variant="secondary" loading={busy} onClick={() => void run(() => finishGoal(g.id))}>
            סימון כהושלם
          </Button>
        )}
        <Button size="sm" variant="quiet" loading={busy} icon={<Trash2 className="size-4" aria-hidden="true" />} onClick={() => void run(() => deleteGoal(g.id))}>
          מחיקה
        </Button>
      </div>
    </Panel>
  );
}
