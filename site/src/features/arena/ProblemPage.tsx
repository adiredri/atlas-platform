import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ArrowLeft, CheckCheck, RotateCcw, TriangleAlert } from 'lucide-react';
import {
  AppLink,
  Badge,
  Button,
  Callout,
  Chip,
  CodePanel,
  EmptyState,
  IsoNode,
  ProgressBar,
  ResultPanel,
  SegmentedControl,
  SkeletonBlock,
  TabPanel,
  Tabs,
  useDevice,
} from '@/ui';
import type { Params } from '@/app/router';
import { loadArenaProblems, loadProblemDataset, loadTermNames } from './content';
import { pythonProgressLabel } from './pythonHost';
import { usePythonRunner } from './usePythonRunner';
import { useAsync } from './useAsync';
import { progressLabel } from './engineHost';
import { DIFFICULTY_LABEL, INTERVIEW_MINUTES, type ArenaProblem } from './problem';
import { HintsPanel, InterviewBar, InterviewIntro, InterviewSummary, SolutionPanel, SolvedBanner, useCountdown, type InterviewResult } from './panels';
import { loadDraft, recordAttempt, recordHint, recordInterview, saveDraft, useProgress } from './progress';
import { RichText } from './RichText';
import { emitSubmit } from '@/features/social/challenge';
import { ProblemBanner, ProblemDiscussion } from '@/features/social/ProblemSocial';
import { SchemaPanel } from './SchemaPanel';
import { SqlEditor } from './SqlEditor';
import { useSqlRunner, verdict, type RunOutput } from './useSqlRunner';
import type { CheckOutcome } from '@/engines';

const TONE = { easy: 'ok', medium: 'warn', hard: 'bad' } as const;

export default function ProblemPage({ params }: { params: Params }) {
  const id = params.id ?? '';
  const [tick, setTick] = useState(0);
  const data = useAsync(`${id}:${tick}`, loadArenaProblems);
  const retry = () => setTick((n) => n + 1);

  if (data.status === 'loading') return <SkeletonBlock lines={5} className="py-6" onRetry={retry} />;
  if (data.status === 'failed')
    return <EmptyState icon={<TriangleAlert />} title="לא הצלחנו לטעון את השאלה" hint="בדקו את החיבור ונסו שוב." action={<Button onClick={retry}>נסה שוב</Button>} />;
  const problem = data.value.find((p) => p.id === id);
  if (!problem)
    return (
      <EmptyState
        icon={<TriangleAlert />}
        title="השאלה לא נמצאה"
        hint="ייתכן שהקישור ישן. חזרו לרשימת השאלות."
        action={
          <AppLink to="/arena" className="no-underline">
            <Button tabIndex={-1}>לזירה</Button>
          </AppLink>
        }
      />
    );
  return <ProblemView key={problem.id} problem={problem} list={data.value} />;
}

function ProblemView({ problem, list }: { problem: ArenaProblem; list: ArenaProblem[] }) {
  const device = useDevice();
  const records = useProgress();
  const rec = records[problem.id];
  const meta = useMemo(() => ({ difficulty: problem.difficulty, ...(problem.topics[0] ? { topic: problem.topics[0] } : {}) }), [problem]);

  const getDataset = useCallback(() => loadProblemDataset(problem), [problem]);
  const isPy = problem.lang === 'python';
  const sqlRunner = useSqlRunner(problem.engine, problem.id, getDataset, !isPy);
  const pyRunner = usePythonRunner(problem, isPy);
  const runner = isPy ? pyRunner : sqlRunner;

  const [code, setCode] = useState(() => loadDraft(problem.id) ?? problem.starter);
  const [lastRun, setLastRun] = useState<RunOutput | null>(null);
  const [outcome, setOutcome] = useState<CheckOutcome | null>(null);
  const [tab, setTab] = useState('question');
  const [view, setView] = useState<'question' | 'code'>('question');
  const [hintsOpen, setHintsOpen] = useState(rec?.hints ?? 0);
  const [revealed, setRevealed] = useState(false);
  const [names, setNames] = useState<Record<string, string>>({});
  const editor = useRef<HTMLTextAreaElement | null>(null);
  const openedAt = useRef<number | null>(null);

  // interview mode
  const total = INTERVIEW_MINUTES[problem.difficulty] * 60;
  const [mode, setMode] = useState<'off' | 'running' | 'done'>('off');
  const [result, setResult] = useState<InterviewResult | null>(null);
  const [interviewStart, setInterviewStart] = useState<number | null>(null);
  const interviewing = mode === 'running';
  const elapsed = () => Date.now() - (openedAt.current ?? Date.now());

  useEffect(() => {
    openedAt.current = Date.now();
    void loadTermNames().then(setNames);
  }, []);
  useEffect(() => saveDraft(problem.id, code, problem.starter), [problem.id, problem.starter, code]);

  const solved = Boolean(rec?.passed);
  const sameLang = useMemo(() => list.filter((p) => p.lang === problem.lang), [list, problem.lang]);
  const idx = sameLang.findIndex((p) => p.id === problem.id);
  const prev = idx > 0 ? sameLang[idx - 1] : undefined;
  const next = idx >= 0 ? sameLang[idx + 1] : undefined;

  const finishInterview = useCallback(
    (reason: InterviewResult['reason'], passed: boolean) => {
      const ms = Date.now() - (interviewStart ?? Date.now());
      setMode('done');
      setInterviewStart(null);
      setResult({ passed, ms, reason });
      recordInterview(problem.id, passed, ms);
    },
    [problem.id, interviewStart],
  );
  const left = useCountdown(total, interviewing ? interviewStart : null, () => finishInterview('time', false));

  const run = useCallback(async () => {
    if (runner.phase !== 'ready') return null;
    const r = await runner.run(code);
    setLastRun(r);
    setOutcome(null);
    return r;
  }, [runner, code]);

  const submit = useCallback(async () => {
    if (runner.phase !== 'ready') return;
    const r = await runner.run(code);
    setLastRun(r);
    const o = verdict(problem.check, r, problem.lang);
    setOutcome(o);
    if (!r.error_he) {
      recordAttempt(problem.id, meta, o.ok, elapsed(), revealed);
      emitSubmit({ id: problem.id, passed: o.ok, code, lang: problem.lang, ms: elapsed() });
      if (o.ok && interviewing) finishInterview('solved', true);
    }
  }, [runner, code, problem, meta, revealed, interviewing, finishInterview]);

  const reset = useCallback(() => {
    setCode(problem.starter);
    setLastRun(null);
    setOutcome(null);
    void runner.reset();
  }, [problem.starter, runner]);

  const startInterview = () => {
    setMode('running');
    setResult(null);
    setTab('question');
    setInterviewStart(Date.now());
  };

  const locked = interviewing;
  const topicLabel = (t: string) => names[t] ?? t.replace(/-/g, ' ');

  const header = (
    <header className="grid gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <Chip tone={TONE[problem.difficulty]} dot>
          {DIFFICULTY_LABEL[problem.difficulty]}
        </Chip>
        {problem.topics.map((t) => (
          <Chip key={t}>{topicLabel(t)}</Chip>
        ))}
        {problem.interview && <Badge tone="vio">שאלת ראיון</Badge>}
        {solved && (
          <Chip tone="ok" dot>
            {rec?.assisted ? 'נפתר עם עזרה' : 'נפתר'}
          </Chip>
        )}
      </div>
      <h1 className="text-xl font-semibold leading-snug lg:text-2xl">
        <span className="me-2 text-t2">שאלה {problem.number}</span>
        <IsoNode>{problem.title}</IsoNode>
      </h1>
    </header>
  );

  const statement = (
    <Tabs
      label="חלקי השאלה"
      value={tab}
      onValueChange={setTab}
      items={[
        { value: 'question', label: 'השאלה' },
        { value: 'hints', label: hintsOpen > 0 ? `רמזים (${hintsOpen}/${problem.hints.length})` : 'רמזים' },
        { value: 'solution', label: 'פתרון' },
      ]}
    >
      <TabPanel value="question" className="grid grid-cols-[minmax(0,1fr)] gap-4 pt-4">
        <RichText text={problem.prompt} className="text-base leading-relaxed" />
        {isPy ? (
          <>
            {problem.pythonPrelude && (
              <section aria-label="הנתונים" className="grid gap-2">
                <h2 className="text-md font-semibold">הנתונים</h2>
                <p className="text-sm text-t2">הקוד הזה רץ לפני הקוד שלכם, והמשתנים שבו כבר מוגדרים:</p>
                <CodePanel filename="data.py" value={problem.pythonPrelude} lang="python" readOnly />
              </section>
            )}
            {problem.pythonEpilogue && (
              <section aria-label="הבדיקה" className="grid gap-2">
                <h2 className="text-md font-semibold">איך הקוד שלכם נבדק</h2>
                <p className="text-sm text-t2">אחרי הקוד שלכם ירוץ הקוד הזה, והוא קורא למה שהגדרתם:</p>
                <CodePanel filename="check.py" value={problem.pythonEpilogue} lang="python" readOnly />
              </section>
            )}
            <Callout kind="tip" title="איך בודקים">
              התשובה שלכם צריכה להישמר במשתנה בשם <code>result</code>. אפשר להדפיס עם print כדי לבדוק את עצמכם, אבל רק <code>result</code> נבדק.
            </Callout>
          </>
        ) : (
          <section aria-label="הטבלאות">
            <h2 className="mb-2 text-md font-semibold">הטבלאות</h2>
            <SchemaPanel dataset={runner.dataset} />
          </section>
        )}
        {problem.lessons.length > 0 && (
          <p className="text-sm text-t2">
            רוצים להבין לפני שמנסים? השיעורים הקשורים:{' '}
            {problem.lessons.map((l, i) => (
              <span key={l}>
                {i > 0 && ', '}
                <AppLink to={`/lesson/${l}`}>{l}</AppLink>
              </span>
            ))}
          </p>
        )}
      </TabPanel>
      <TabPanel value="hints" className="pt-4">
        <HintsPanel
          hints={problem.hints}
          opened={hintsOpen}
          locked={locked}
          onOpen={(n) => {
            setHintsOpen(n);
            recordHint(problem.id, meta, n);
          }}
        />
      </TabPanel>
      <TabPanel value="solution" className="pt-4">
        <SolutionPanel
          lang={problem.lang}
          solution={problem.solution}
          explanation={problem.explanation}
          interviewerChecks={problem.interviewerChecks}
          sparkNote={problem.sparkNote}
          revealed={revealed}
          solved={solved}
          locked={locked}
          onReveal={() => setRevealed(true)}
          onCopy={(c) => {
            setCode(c);
            setView('code');
          }}
        />
      </TabPanel>
    </Tabs>
  );

  const loadingLine =
    runner.phase === 'loading' ? (
      <div role="status" className="grid gap-1.5 rounded-md border border-bd bg-s2 p-2.5 text-sm text-t2">
        <span>{isPy ? pythonProgressLabel(runner.progress) : progressLabel(problem.engine, runner.progress)}</span>
        {runner.progress?.phase === 'download' && runner.progress.total ? (
          <ProgressBar value={Math.round(((runner.progress.loaded ?? 0) / runner.progress.total) * 100)} label="הורדת המנוע" />
        ) : null}
      </div>
    ) : runner.phase === 'failed' ? (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-bad bg-bad-s p-2.5 text-sm text-bad-ink">
        <span>{isPy ? 'המנוע של Python לא נטען.' : 'המנוע או הטבלאות לא נטענו.'} {runner.error}</span>
        <Button size="sm" variant="secondary" onClick={runner.retry}>
          נסה שוב
        </Button>
      </div>
    ) : null;

  const editorSection = (
    <section aria-label="עורך ותוצאה" className="grid min-w-0 content-start gap-3">
      {loadingLine}
      <SqlEditor
        filename={isPy ? 'solution.py' : 'query.sql'}
        language={problem.lang}
        value={code}
        onChange={setCode}
        onRun={() => void run()}
        running={runner.running}
        editorRef={editor}
        symbols={device === 'phone'}
      >
        <ResultPanel
          {...(lastRun
            ? {
                columns: lastRun.columns,
                rows: lastRun.rows,
                totalRows: lastRun.rowCount,
                ...(lastRun.error_he ? { errorHe: lastRun.error_he } : {}),
                ...(lastRun.error_raw ? { raw: lastRun.error_raw } : {}),
              }
            : {})}
          {...(outcome ? { check: { ok: outcome.ok, messageHe: outcome.message_he } } : {})}
          loading={runner.running}
        />
        {lastRun?.stdout && (
          <pre dir="ltr" aria-label="פלט ההדפסות" className="m-0 max-h-48 overflow-auto whitespace-pre-wrap border-t border-code-line bg-code-bg p-3 text-sm text-code-t" tabIndex={0}>
            {lastRun.stdout}
          </pre>
        )}
        {!lastRun && !runner.running && (
          <p className="border-t border-code-line bg-s1 p-3 text-sm text-t2" dir="rtl">
            {isPy ? 'כתבו קוד והריצו (Ctrl+Enter), ואז לחצו "בדוק תשובה".' : 'כתבו שאילתה והריצו (Ctrl+Enter), ואז לחצו "בדוק תשובה".'}
          </p>
        )}
      </SqlEditor>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => void submit()} loading={runner.running} disabled={runner.phase !== 'ready'} icon={<CheckCheck className="size-4" aria-hidden="true" />}>
          בדוק תשובה
        </Button>
        <Button variant="secondary" onClick={reset} icon={<RotateCcw className="size-4" aria-hidden="true" />}>
          אפס
        </Button>
      </div>
    </section>
  );

  return (
    <div className="grid gap-4 pb-6">
      <nav aria-label="בין שאלות" className="flex items-center justify-between text-sm">
        <AppLink to="/arena" className="inline-flex items-center gap-1 text-t2 no-underline hover:text-t1">
          <ArrowRight className="size-4" aria-hidden="true" />
          כל השאלות
        </AppLink>
        <span className="flex items-center gap-3">
          {prev && (
            <AppLink to={`/arena/${prev.id}`} className="no-underline">
              שאלה {prev.number}
            </AppLink>
          )}
          {next && (
            <AppLink to={`/arena/${next.id}`} className="inline-flex items-center gap-1 no-underline">
              שאלה {next.number}
              <ArrowLeft className="size-4" aria-hidden="true" />
            </AppLink>
          )}
        </span>
      </nav>

      {header}
      <ProblemBanner problemId={problem.id} />

      {mode === 'off' && !solved && <InterviewIntro minutes={INTERVIEW_MINUTES[problem.difficulty]} onStart={startInterview} />}
      {interviewing && <InterviewBar left={left} total={total} onGiveUp={() => finishInterview('gave_up', false)} />}
      {mode === 'done' && result && <InterviewSummary result={result} minutes={INTERVIEW_MINUTES[problem.difficulty]} onClose={() => setMode('off')} />}
      {solved && mode !== 'running' && (
        <SolvedBanner
          assisted={Boolean(rec?.assisted)}
          nextTo={next ? `/arena/${next.id}` : null}
          onExplain={() => {
            setTab('solution');
            setView('question');
          }}
        />
      )}

      {device === 'phone' ? (
        <>
          <SegmentedControl
            label="תצוגה"
            value={view}
            onValueChange={(v) => setView(v as 'question' | 'code')}
            items={[
              { value: 'question', label: 'השאלה' },
              { value: 'code', label: 'העורך' },
            ]}
            className="w-full"
          />
          {view === 'question' ? statement : editorSection}
        </>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="min-w-0 overflow-hidden">{statement}</div>
          {editorSection}
        </div>
      )}
      <ProblemDiscussion problemId={problem.id} />
    </div>
  );
}
