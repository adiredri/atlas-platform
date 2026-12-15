import { useEffect, useMemo, useState } from 'react';
import { BookX } from 'lucide-react';
import { AppLink, Badge, EmptyState, IsoNode, SkeletonBlock } from '@/ui';
import { supabase } from '@/platform/client';
import { useAuth } from '@/platform/auth/store';
import { queue, usePendingCount } from '@/platform/progress/store';
import { content } from '@/features/lesson/content';
import type { Lesson } from '@/features/lesson/types';
import { AreaPage, PROGRESS_NAV, Panel } from './Frame';
import { useIndex } from './hooks';
import { byDay, mistakesFrom, type Mistake } from './lib/journal';

type Row = Parameters<typeof mistakesFrom>[0][number];

/** The wrong answers and failed attempts of this learner, from their own progress log (server rows when signed in, this device's queue otherwise). */
function useMistakes() {
  const auth = useAuth();
  const pending = usePendingCount();
  const [rows, setRows] = useState<{ user: string; list: Row[] } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const userId = auth.status === 'authed' ? auth.userId : null;
  useEffect(() => {
    if (!userId) return;
    let live = true;
    void Promise.resolve(
      supabase
        .from('progress_events')
        .select('kind, ref_id, payload, occurred_at')
        .eq('user_id', userId)
        .in('kind', ['quiz_answer', 'problem_attempt', 'srs_review'])
        .order('occurred_at', { ascending: false })
        .limit(400),
    ).then((r) => {
      if (!live) return;
      if (r.error) setFailed(userId);
      else setRows({ user: userId, list: (r.data ?? []) as unknown as Row[] });
    });
    return () => {
      live = false;
    };
  }, [userId, pending]);
  // signed out: the events of this device, read on every render of a change in the queue (no effect needed)
  const local = useMemo(() => (userId || auth.status === 'loading' ? [] : [...queue.all()]), [userId, auth.status, pending]); // eslint-disable-line react-hooks/exhaustive-deps
  const ready = userId ? rows?.user === userId : auth.status !== 'loading';
  const status = userId && failed === userId ? ('error' as const) : ready ? ('ready' as const) : ('loading' as const);
  const mistakes = useMemo(() => {
    if (!ready) return [];
    return mistakesFrom(userId ? (rows?.user === userId ? rows.list : []) : local);
  }, [ready, userId, rows, local]);
  return { status, mistakes };
}

/** The question behind a quiz mistake: its text and the right answer with the reason. Loaded only when the row is opened. */
function QuizDetail({ lesson, question }: { lesson: string; question: string }) {
  const [data, setData] = useState<Lesson | null | 'error'>(null);
  useEffect(() => {
    let live = true;
    content.lesson(lesson).then(
      (l) => live && setData(l),
      () => live && setData('error'),
    );
    return () => {
      live = false;
    };
  }, [lesson]);
  if (data === null) return <SkeletonBlock lines={2} />;
  const q = data === 'error' ? null : data.quiz.find((x) => x.id === question);
  if (!q) return <p className="text-sm text-t2">לא מצאנו את השאלה. אפשר לפתוח את השיעור.</p>;
  const right = q.options.find((o) => o.correct);
  return (
    <div className="grid gap-1.5 text-sm">
      <p className="font-semibold">
        <IsoNode>{q.q}</IsoNode>
      </p>
      {right && (
        <p>
          התשובה הנכונה: <IsoNode>{right.text}</IsoNode>. <IsoNode>{right.explain}</IsoNode>
        </p>
      )}
    </div>
  );
}

function MistakeRow({ m, title }: { m: Mistake; title: (id: string) => string }) {
  const label = m.kind === 'quiz' ? `חידון: ${m.lesson ? title(m.lesson) : m.refId}` : m.kind === 'problem' ? `בעיה ${m.refId}` : `חזרה: ${m.refId.replace(/^t:/, '')}`;
  const to = m.kind === 'quiz' && m.lesson ? `/lesson/${m.lesson}` : m.kind === 'problem' ? `/arena/${m.refId}` : null;
  return (
    <li className="grid gap-1.5 rounded-md border border-bd bg-s1 px-3 py-2.5">
      <details className="grid gap-2">
        <summary className="flex min-h-touch cursor-pointer flex-wrap items-center gap-2 lg:min-h-0">
          <Badge tone="brand">{m.kind === 'quiz' ? 'חידון' : m.kind === 'problem' ? 'בעיה' : 'חזרה'}</Badge>
          <span className="min-w-0 flex-1 text-sm font-semibold">
            <IsoNode>{label}</IsoNode>
          </span>
        </summary>
        {m.kind === 'quiz' && m.lesson && m.question ? <QuizDetail lesson={m.lesson} question={m.question} /> : <p className="text-sm text-t2">פתחו את הפריט ונסו שוב.</p>}
        {to && (
          <AppLink to={to} className="text-sm font-semibold text-pri-ink">
            לפתוח ולתרגל שוב
          </AppLink>
        )}
      </details>
    </li>
  );
}

export default function JournalPage() {
  const { status, mistakes } = useMistakes();
  const index = useIndex();
  const titles = useMemo(() => new Map(index.status === 'ready' ? index.data.lessons.map((l) => [l.id, l.title_he]) : []), [index]);
  const groups = useMemo(() => byDay(mistakes), [mistakes]);
  let body;
  if (status === 'loading') body = <SkeletonBlock lines={5} />;
  else if (status === 'error') body = <EmptyState icon={<BookX />} title="לא הצלחנו לטעון את היומן" hint="בדקו את החיבור ונסו שוב." />;
  else if (mistakes.length === 0) body = <EmptyState icon={<BookX />} title="עוד אין טעויות ביומן" hint="תשובה שגויה בחידון, בעיה שלא עברה או חזרה שנכשלה יופיעו כאן, כדי שתוכלו ללמוד מהן." />;
  else
    body = (
      <div className="grid gap-4">
        {groups.map((g) => (
          <section key={g.day} aria-label={g.day} className="grid gap-2">
            <h2 className="text-sm font-semibold text-t2 [direction:ltr] [text-align:start] rtl:text-end">{g.day}</h2>
            <ul className="m-0 grid list-none gap-2 p-0">
              {g.items.map((m, i) => (
                <MistakeRow key={`${m.refId}-${m.at}-${i}`} m={m} title={(id) => titles.get(id) ?? id} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    );
  return (
    <AreaPage title="יומן טעויות" lead="הטעויות הן החומר הכי יעיל ללמידה. כאן הן מסודרות לפי יום, עם התשובה הנכונה והסיבה." nav={PROGRESS_NAV} navLabel="דפי ההתקדמות">
      <Panel className="text-sm text-t2">היומן מראה עד 100 טעויות אחרונות.</Panel>
      {body}
    </AreaPage>
  );
}
