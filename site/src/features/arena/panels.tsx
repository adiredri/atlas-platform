import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Lightbulb, Lock, Timer } from 'lucide-react';
import { AppLink, Button, Callout, CodePanel, Chip, IsoNode } from '@/ui';
import { RichText } from './RichText';

/* ───────────── hints ───────────── */

export function HintsPanel({
  hints,
  opened,
  onOpen,
  locked,
}: {
  hints: string[];
  opened: number;
  onOpen: (n: number) => void;
  locked: boolean;
}) {
  if (locked) {
    return (
      <Callout kind="interview" title="מצב ראיון">
        במצב ראיון אין רמזים. אם נתקעתם, זה חלק מהאימון: תארו בקול רם מה אתם מנסים ולמה.
      </Callout>
    );
  }
  return (
    <div className="grid gap-3">
      <p className="text-sm text-t2">שלושה רמזים, מהעדין לחזק. נסו להתקדם בכוחות עצמכם לפני שפותחים את הבא.</p>
      <ol className="m-0 grid list-none gap-2 p-0">
        {hints.slice(0, opened).map((h, i) => (
          <li key={i} className="rounded-md border border-bd bg-s2 p-3 text-sm">
            <b className="mb-1 flex items-center gap-1.5 font-semibold text-t1">
              <Lightbulb className="size-4 text-warn" aria-hidden="true" />
              רמז {i + 1} מתוך {hints.length}
            </b>
            <RichText text={h} />
          </li>
        ))}
      </ol>
      {opened < hints.length ? (
        <div>
          <Button variant="secondary" onClick={() => onOpen(opened + 1)} icon={<Lightbulb className="size-4" aria-hidden="true" />}>
            {opened === 0 ? 'הצג רמז ראשון' : `הצג רמז ${opened + 1}`}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-t2">זה היה הרמז האחרון. עדיין תקועים? הפתרון בלשונית הבאה.</p>
      )}
    </div>
  );
}

/* ───────────── solution ───────────── */

export function SolutionPanel({
  solution,
  explanation,
  interviewerChecks,
  sparkNote,
  revealed,
  solved,
  locked,
  onReveal,
  onCopy,
  lang = 'sql',
}: {
  lang?: 'sql' | 'python';
  solution: string;
  explanation: string;
  interviewerChecks: string | null;
  sparkNote: string | null;
  revealed: boolean;
  solved: boolean;
  locked: boolean;
  onReveal: () => void;
  onCopy: (code: string) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const open = revealed || solved;
  if (locked) {
    return (
      <Callout kind="interview" title="מצב ראיון">
        הפתרון נפתח כשמסיימים את הראיון, או כשמוותרים.
      </Callout>
    );
  }
  if (!open) {
    return (
      <div className="grid gap-3">
        <div className="flex items-start gap-2.5 rounded-md border border-bd bg-s2 p-3 text-sm">
          <Lock className="mt-0.5 size-4 shrink-0 text-t2" aria-hidden="true" />
          <p>
            הפתרון והדיון מסתתרים כדי שתנסו קודם. רוב הלמידה קורית ברגע שבו אתם תקועים וחושבים. אם בכל זאת אתם רוצים לראות, זה בסדר גמור. התרגיל יסומן כ"נפתר עם עזרה".
          </p>
        </div>
        {confirm ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="danger" onClick={onReveal}>
              כן, הצג את הפתרון
            </Button>
            <Button variant="quiet" onClick={() => setConfirm(false)}>
              עוד ניסיון
            </Button>
          </div>
        ) : (
          <div>
            <Button variant="secondary" onClick={() => setConfirm(true)}>
              הצג פתרון
            </Button>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="grid gap-3">
      <CodePanel
        filename={lang === 'python' ? 'solution.py' : 'solution.sql'}
        value={solution}
        lang={lang}
        readOnly
        actions={
          <Button size="sm" variant="secondary" onClick={() => onCopy(solution)} icon={<Copy className="size-3.5" aria-hidden="true" />}>
            העתק לעורך
          </Button>
        }
      />
      <section aria-label="למה זה נכון">
        <h3 className="mb-1 text-md font-semibold">למה זה נכון</h3>
        <RichText text={explanation} className="text-sm" />
      </section>
      {interviewerChecks && (
        <Callout kind="interview" title="מה המראיין בודק">
          <RichText text={interviewerChecks} />
        </Callout>
      )}
      {sparkNote && (
        <Callout kind="tip" title="ב-Spark וב-Databricks">
          <RichText text={sparkNote} />
        </Callout>
      )}
    </div>
  );
}

/* ───────────── interview mode ───────────── */

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Counts down from `seconds`, starting at `startedAt` (a timestamp, or null when no interview is running).
 * `onExpire` runs from the timer callback when the time is up.
 */
export function useCountdown(seconds: number, startedAt: number | null, onExpire: () => void): number {
  const [now, setNow] = useState(0);
  const expire = useRef(onExpire);
  useEffect(() => {
    expire.current = onExpire;
  });
  useEffect(() => {
    if (startedAt === null) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t - startedAt >= seconds * 1000) {
        window.clearInterval(id);
        expire.current();
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [startedAt, seconds]);
  if (startedAt === null) return seconds;
  return Math.min(seconds, Math.max(0, seconds - (Math.max(now, startedAt) - startedAt) / 1000));
}

export function InterviewIntro({ minutes, onStart }: { minutes: number; onStart: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-bd bg-s1 p-3">
      <div className="min-w-0 text-sm">
        <b className="block text-base font-semibold">מצב ראיון</b>
        <span className="text-t2">
          {minutes} דקות, בלי רמזים ובלי פתרון, ציון בסוף. כמו ראיון אמיתי, רק בלי מישהו שמסתכל לכם על המסך.
        </span>
      </div>
      <Button variant="secondary" onClick={onStart} icon={<Timer className="size-4" aria-hidden="true" />}>
        התחל ראיון
      </Button>
    </div>
  );
}

export function InterviewBar({ left, total, onGiveUp }: { left: number; total: number; onGiveUp: () => void }) {
  const low = left <= total * 0.2;
  return (
    <div role="timer" aria-label="טיימר ראיון" className="flex items-center justify-between gap-3 rounded-lg border border-vio bg-s2 p-3">
      <span className="flex items-center gap-2 text-sm font-semibold">
        <Timer className="size-4 text-vio" aria-hidden="true" />
        מצב ראיון
        <Chip tone={low ? 'bad' : 'neutral'} className="font-mono [direction:ltr]">
          {formatClock(left)}
        </Chip>
      </span>
      <Button variant="quiet" size="sm" onClick={onGiveUp}>
        סיים וותר
      </Button>
    </div>
  );
}

export interface InterviewResult {
  passed: boolean;
  ms: number;
  reason: 'solved' | 'time' | 'gave_up';
}

export function InterviewSummary({ result, minutes, onClose }: { result: InterviewResult; minutes: number; onClose: () => void }) {
  const mins = Math.max(1, Math.round(result.ms / 60000));
  return (
    <div className="grid gap-2 rounded-lg border border-vio bg-s2 p-3 text-sm" role="status">
      <b className="flex items-center gap-1.5 text-base font-semibold">
        {result.passed ? <Check className="size-4 text-ok" aria-hidden="true" /> : <Timer className="size-4 text-vio" aria-hidden="true" />}
        {result.passed ? 'עברת את הראיון' : result.reason === 'time' ? 'הזמן נגמר' : 'סיימת בלי פתרון נכון'}
      </b>
      <p>
        {result.passed
          ? `פתרתם נכון ב-${mins} דקות מתוך ${minutes}. עכשיו בדקו את ההסבר בלשונית הפתרון, ושימו לב מה המראיין היה מחפש בתשובה.`
          : 'זה בסדר. הפתרון והרמזים נפתחו עכשיו. קראו את ההסבר, ונסו שוב מאפס כדי לראות מה השתנה.'}
      </p>
      <div>
        <Button variant="secondary" size="sm" onClick={onClose}>
          הבנתי
        </Button>
      </div>
    </div>
  );
}

export function SolvedBanner({ assisted, nextTo, onExplain }: { assisted: boolean; nextTo: string | null; onExplain: () => void }) {
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-ok bg-ok-s p-3 text-sm">
      <b className="flex items-center gap-1.5 text-base font-semibold text-ok-ink">
        <Check className="size-5" aria-hidden="true" />
        <IsoNode>{assisted ? 'נפתר, עם עזרה' : 'נפתר'}</IsoNode>
      </b>
      <span className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={onExplain}>
          הסבר ומה המראיין בודק
        </Button>
        {nextTo && (
          <AppLink to={nextTo} className="no-underline">
            <Button size="sm" tabIndex={-1}>
              השאלה הבאה
            </Button>
          </AppLink>
        )}
      </span>
    </div>
  );
}

