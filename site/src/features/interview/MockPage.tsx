import { useEffect, useMemo, useState } from 'react';
import { Sparkles, Timer } from 'lucide-react';
import { AppLink, Button, EmptyState, IsoNode, Ltr, SkeletonBlock } from '@/ui';
import { supabase } from '@/platform/client';
import { track } from '@/platform/progress/store';
import { askTutor, tutorEnabled, TutorError } from '@/platform/tutor';
import { AreaPage, INTERVIEW_NAV, Panel } from '@/features/progress/Frame';
import { useInterviewMeta, useQuestions, useRoleChoice, useRoles } from '@/features/progress/hooks';
import { useProgressData } from '@/features/progress/lib/data';
import { bumpMockCount, flatten, formatClock, loadRun, planMock, saveRun, stageRemainingMs, summarizeMock, type MockRun } from '@/features/progress/lib/mock';
import { topWeakSpots } from '@/features/progress/lib/weak';
import { RolePicker } from '@/features/progress/parts';
import type { BankQuestion } from '@/features/progress/lib/types';
import { QuestionView } from './QuestionView';

const getToken = async () => (await supabase.auth.getSession()).data.session?.access_token ?? null;

/** The tutor as the interviewer: it reads the learner's answer against the rubric and asks a follow-up. Off unless the tutor is on. */
function InterviewerButton({ q, answer }: { q: BankQuestion; answer: string }) {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    tutorEnabled().then((v) => live && setOn(v), () => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (!on) return null;
  const ask = async () => {
    setBusy(true);
    setErr('');
    setReply('');
    try {
      await askTutor(
        {
          mode: 'interviewer',
          question: answer.trim() || 'לא כתבתי תשובה. תשאל אותי שאלת המשך.',
          context: { kind: 'interview', id: q.id, title: q.q.slice(0, 200), text: `${q.q}\nמחוון: ${q.rubric.join('; ')}`.slice(0, 5000) },
        },
        { getToken },
        { onText: setReply },
      );
    } catch (e) {
      setErr(e instanceof TutorError ? e.message_he : 'המראיין לא זמין כרגע.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-2">
      <div>
        <Button variant="quiet" size="sm" loading={busy} onClick={() => void ask()} icon={<Sparkles className="size-4" aria-hidden="true" />}>
          שאל שאלת המשך את המראיין (Claude)
        </Button>
      </div>
      {reply && (
        <div role="status" className="whitespace-pre-wrap rounded-lg border border-bd bg-pri-s p-3 text-base">
          <b className="block">המראיין</b>
          <IsoNode>{reply}</IsoNode>
        </div>
      )}
      {err && (
        <p role="alert" className="text-sm font-semibold text-bad-ink">
          {err}
        </p>
      )}
    </div>
  );
}

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

export default function MockPage() {
  const roles = useRoles();
  const meta = useInterviewMeta();
  const bank = useQuestions();
  const data = useProgressData();
  const [roleId, setRoleId] = useRoleChoice();
  const [run, setRun] = useState<MockRun | null>(() => loadRun());
  const [finished, setFinished] = useState<MockRun | null>(null);
  const now = useNow(Boolean(run));

  const ready = roles.status === 'ready' && meta.status === 'ready' && bank.status === 'ready';
  const weakSkills = useMemo(() => [...new Set(topWeakSpots(data.weak, 5).map((s) => s.skill))], [data.weak]);
  const active = finished ?? run;
  const plan = useMemo(() => (ready && active ? planMock(bank.data, meta.data.rounds, active.roleId, { seed: active.seed, weakSkills: active.weak }) : null), [ready, active, bank, meta]);
  const preview = useMemo(() => (ready ? planMock(bank.data, meta.data.rounds, roleId, { seed: 1, weakSkills }) : null), [ready, bank, meta, roleId, weakSkills]);
  const flat = useMemo(() => (plan ? flatten(plan) : []), [plan]);

  const update = (next: MockRun | null) => {
    saveRun(next);
    setRun(next);
  };

  const finish = (r: MockRun) => {
    bumpMockCount();
    update(null);
    setFinished(r);
  };

  let body;
  if (roles.status === 'error' || meta.status === 'error' || bank.status === 'error') {
    body = <EmptyState icon={<Timer />} title="לא הצלחנו לטעון את הראיון" hint="בדקו את החיבור ונסו שוב." />;
  } else if (!ready) {
    body = <SkeletonBlock lines={6} />;
  } else if (finished && plan) {
    const r = summarizeMock(plan, { scores: finished.scores });
    body = (
      <>
        <Panel role="status">
          <h2 className="text-lg font-semibold">סיימתם את הראיון</h2>
          <p className="text-md">
            ציון עצמי: <b className="[direction:ltr]">{r.total}%</b> על {r.answered} שאלות מתוך {r.of}.
          </p>
          {r.topics.length > 0 && (
            <div className="grid gap-1">
              <b className="text-sm">נושאים לחזור עליהם</b>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                {r.topics.map((t) => (
                  <AppLink key={t} to={`/term/${t}`} className="font-semibold text-pri-ink">
                    <Ltr>{t}</Ltr>
                  </AppLink>
                ))}
              </div>
            </div>
          )}
          {r.weakQuestions.length > 0 && (
            <div className="grid gap-1">
              <b className="text-sm">שאלות שכדאי לתרגל שוב</b>
              <ul className="m-0 grid gap-1 ps-5 text-sm">
                {r.weakQuestions.map((q) => (
                  <li key={q.id}>
                    <AppLink to={`/interview/q/${q.id}`} className="text-pri-ink">
                      <IsoNode>{q.q}</IsoNode>
                    </AppLink>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-sm text-t2">השאלות נכנסו לחזרות המרווחות: מה שלא הלך טוב חוזר מחר.</p>
          <div>
            <Button onClick={() => setFinished(null)}>חזרה לראיון מדומה</Button>
          </div>
        </Panel>
      </>
    );
  } else if (run && plan) {
    const cur = flat[run.i];
    if (!cur) {
      // a saved run whose questions are no longer in the bank: offer the result instead of an empty screen
      body = (
        <Panel>
          <p className="text-md">הראיון השמור כבר לא תואם את בנק השאלות הנוכחי.</p>
          <div className="flex gap-2">
            <Button onClick={() => finish(run)}>הצג את מה שענית</Button>
            <Button variant="secondary" onClick={() => update(null)}>
              התחל מחדש
            </Button>
          </div>
        </Panel>
      );
    } else {
      const left = stageRemainingMs(plan, run.startedAt, cur.stage.id, now);
      body = (
        <>
          <Panel>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>
                שלב: <b>{cur.stage.title}</b> · שאלה {run.i + 1} מתוך {flat.length}
              </span>
              <span role="timer" className={left < 0 ? 'font-semibold text-warn' : 'font-semibold'}>
                {left < 0 ? 'הזמן לשלב נגמר, אפשר להמשיך בקצב שלכם' : `נשארו ${formatClock(left)}`}
              </span>
            </div>
          </Panel>
          <QuestionView
            key={cur.q.id}
            q={cur.q}
            round={meta.data.rounds.find((r) => r.id === cur.q.round)}
            doneLabel={run.i + 1 < flat.length ? 'לשאלה הבאה' : 'לסיום הראיון'}
            extra={(answer) => <InterviewerButton q={cur.q} answer={answer} />}
            onDone={({ percent }) => {
              track('srs_review', cur.q.id, { correct: percent >= 60, ...(cur.q.skills[0] ? { skill: cur.q.skills[0] } : {}), ...(cur.q.terms?.[0] ? { term: cur.q.terms[0] } : {}) });
              const next = { ...run, i: run.i + 1, scores: { ...run.scores, [cur.q.id]: percent } };
              if (next.i >= flat.length) finish(next);
              else update(next);
            }}
          />
          <div>
            <Button variant="quiet" size="sm" onClick={() => update(null)}>
              לצאת מהראיון
            </Button>
          </div>
        </>
      );
    }
  } else {
    body = (
      <>
        <Panel>
          <h2 className="text-lg font-semibold">ראיון מדומה של 45 דקות</h2>
          <RolePicker roles={roles.data.roles} value={roleId} onChange={setRoleId} label="התפקיד לראיון" />
          {preview && (
            <ul className="m-0 grid list-none gap-1.5 p-0 text-sm">
              {preview.stages.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2 rounded-md bg-s2 px-3 py-2">
                  <span>
                    <b>{s.title}</b> · {s.minutes} דקות
                  </span>
                  <span className="text-t2">{s.questions.length} שאלות</span>
                </li>
              ))}
            </ul>
          )}
          {weakSkills.length > 0 && <p className="text-sm text-t2">בשלב הליבה יופיעו קודם שאלות מהנושאים שבהם אתם חלשים.</p>}
          {preview && preview.minutes === 0 ? (
            <p className="text-sm text-t2">אין עדיין מספיק שאלות לתפקיד הזה. נסו תפקיד אחר.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => update({ roleId, seed: Date.now() % 1_000_000, weak: weakSkills, startedAt: new Date().toISOString(), i: 0, scores: {} })}>התחל ראיון</Button>
            </div>
          )}
        </Panel>
      </>
    );
  }
  return (
    <AreaPage title="ראיון מדומה" lead="שלושה שלבים, שעון לכל שלב, בדיקה עצמית מול המחוון, ובסוף רשימת נושאים לחזרה." nav={INTERVIEW_NAV} navLabel="דפי חדר הראיונות">
      {body}
    </AreaPage>
  );
}
