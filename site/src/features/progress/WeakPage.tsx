import { useMemo, useState } from 'react';
import { Dumbbell } from 'lucide-react';
import { Button, EmptyState, IsoNode, QuizOption, SkeletonBlock, type QuizState } from '@/ui';
import { track } from '@/platform/progress/store';
import { useAuth } from '@/platform/auth/store';
import { content } from '@/features/lesson/content';
import type { QuizQuestion } from '@/features/lesson/types';
import { AreaPage, PROGRESS_NAV, Panel, Section } from './Frame';
import { useIndex, useRoles, useTerms } from './hooks';
import { useProgressData } from './lib/data';
import { candidateLessons, poolFromLesson, splitPracticeId } from './lib/practice';
import { buildPracticeSet, topWeakSpots, type PracticeItem } from './lib/weak';
import { SignInNotice, WeakList } from './parts';

const LETTERS = ['א', 'ב', 'ג', 'ד', 'ה'];
const SIZE = 10;

interface Run {
  items: PracticeItem[];
  quiz: Map<string, QuizQuestion>;
  i: number;
  chosen: number | null;
  right: number;
}

export default function WeakPage() {
  const auth = useAuth();
  const data = useProgressData();
  const roles = useRoles();
  const index = useIndex();
  const spots = useMemo(() => topWeakSpots(data.weak, 5), [data.weak]);
  const names = useTerms(spots.map((s) => s.term).filter(Boolean));
  const [run, setRun] = useState<Run | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'empty' | 'error'>('idle');

  async function start() {
    if (roles.status !== 'ready' || index.status !== 'ready') return;
    setState('loading');
    try {
      const wanted = candidateLessons(spots, index.data.lessons, roles.data.skills);
      const byId = new Map(index.data.lessons.map((l) => [l.id, l]));
      const quiz = new Map<string, QuizQuestion>();
      const pool: PracticeItem[] = [];
      const lessons = await Promise.all(wanted.map((id) => content.lesson(id)));
      lessons.forEach((l, k) => {
        const meta = byId.get(wanted[k]!);
        if (!l || !meta) return;
        for (const q of l.quiz) quiz.set(`${l.id}:${q.id}`, q);
        pool.push(...poolFromLesson(meta, l.quiz, roles.data.skills));
      });
      const items = buildPracticeSet(spots, pool, SIZE);
      if (items.length === 0) return setState('empty');
      setRun({ items, quiz, i: 0, chosen: null, right: 0 });
      setState('idle');
    } catch {
      setState('error');
    }
  }

  function answer(option: number) {
    setRun((r) => {
      if (!r || r.chosen !== null) return r;
      const item = r.items[r.i]!;
      const q = r.quiz.get(item.id)!;
      const correct = q.options[option]?.correct === true;
      track('quiz_answer', item.id, { lesson: splitPracticeId(item.id).lesson, correct, skill: item.skill, ...(item.term ? { term: item.term } : {}) });
      return { ...r, chosen: option, right: r.right + (correct ? 1 : 0) };
    });
  }

  let body;
  if (auth.status === 'anon') {
    body = (
      <>
        <SignInNotice />
        <EmptyState icon={<Dumbbell />} title="נקודות חולשה נשמרות בחשבון" hint="אחרי שתתחברו, טעויות בחידונים ובחזרות יצטרפו לרשימה, ותוכלו לתרגל אותן כאן." />
      </>
    );
  } else if (data.status === 'loading' || roles.status === 'loading' || index.status === 'loading') {
    body = <SkeletonBlock lines={6} />;
  } else if (run && run.i < run.items.length) {
    const item = run.items[run.i]!;
    const q = run.quiz.get(item.id)!;
    body = (
      <Panel>
        <p className="text-sm text-t2" aria-live="polite">
          שאלה {run.i + 1} מתוך {run.items.length}
        </p>
        <h2 className="text-lg font-semibold leading-snug">
          <IsoNode>{q.q}</IsoNode>
        </h2>
        <div role="radiogroup" aria-label="תשובות" className="grid gap-2">
          {q.options.map((o, i) => {
            const st: QuizState = run.chosen === null ? 'idle' : i === run.chosen ? (o.correct ? 'correct' : 'wrong') : o.correct ? 'correct' : 'idle';
            return (
              <QuizOption key={i} letter={LETTERS[i] ?? String(i + 1)} state={st} disabled={run.chosen !== null} explanation={run.chosen !== null && (i === run.chosen || o.correct) ? o.explain : undefined} onSelect={() => answer(i)}>
                {o.text}
              </QuizOption>
            );
          })}
        </div>
        {run.chosen !== null && <Button onClick={() => setRun((r) => (r ? { ...r, i: r.i + 1, chosen: null } : r))}>{run.i + 1 < run.items.length ? 'לשאלה הבאה' : 'לסיכום'}</Button>}
      </Panel>
    );
  } else if (run) {
    body = (
      <Panel>
        <h2 className="text-lg font-semibold">סיימתם את התרגול</h2>
        <p className="text-md">
          {run.right} תשובות נכונות מתוך {run.items.length}. נקודת חולשה נסגרת אחרי 3 תשובות נכונות בימים שונים.
        </p>
        <Button
          onClick={() => {
            data.refresh();
            setRun(null);
          }}
        >
          חזרה לנקודות החולשה
        </Button>
      </Panel>
    );
  } else {
    body = (
      <Section id="spots" title="חמש הנקודות החלשות" hint="הציון מורכב מטעויות בחידונים, חזרות שנכשלו ורמזים שפתחתם.">
        <WeakList
          spots={spots}
          names={names}
          action={
            spots.length > 0 && (
              <div className="grid gap-2">
                <Button onClick={() => void start()} loading={state === 'loading'}>
                  תרגול של {SIZE} שאלות
                </Button>
                {state === 'empty' && <p role="status" className="text-sm text-t2">עוד אין שאלות תרגול שמתאימות לנקודות האלה. חזרו אחרי שתסיימו עוד שיעורים.</p>}
                {state === 'error' && <p role="alert" className="text-sm font-semibold text-bad-ink">לא הצלחנו לטעון שאלות. נסו שוב.</p>}
              </div>
            )
          }
        />
      </Section>
    );
  }

  return (
    <AreaPage title="נקודות חולשה" lead="מה כדאי לתרגל עכשיו, ותרגול קצר שמותאם בדיוק אליו." nav={PROGRESS_NAV} navLabel="דפי ההתקדמות">
      {body}
    </AreaPage>
  );
}
