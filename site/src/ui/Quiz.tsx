import { useEffect, useRef, type ReactNode } from 'react';
import { Check, Lightbulb, MessageSquareQuote, Package, TriangleAlert, X } from 'lucide-react';
import { cn } from './cn';
import { IsoNode } from './bidi';

export type QuizState = 'idle' | 'selected' | 'correct' | 'wrong';

const STATE: Record<QuizState, { box: string; key: string }> = {
  idle: { box: 'border-bd bg-s1', key: 'border-bd' },
  selected: { box: 'border-pri bg-pri-s', key: 'border-pri bg-pri text-on-pri' },
  correct: { box: 'border-ok bg-ok-s', key: 'border-ok bg-ok text-on-brand' },
  wrong: { box: 'border-bad bg-bad-s', key: 'border-bad bg-bad text-on-brand' },
};

/**
 * One answer in a quiz: a full-width row, at least 44px tall, with a lettered box.
 * States: idle, selected (blue), correct (green with a check) and wrong (red, a short shake, and the reason below).
 * Colour is never alone: the box shows a check or a cross.
 */
export function QuizOption({
  letter,
  state = 'idle',
  explanation,
  onSelect,
  disabled,
  children,
}: {
  letter: string;
  state?: QuizState;
  /** why this option is right or wrong; shown for correct and wrong */
  explanation?: string;
  onSelect?: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const prev = useRef<QuizState>(state);
  useEffect(() => {
    if (state === 'wrong' && prev.current !== 'wrong') {
      const el = ref.current;
      el?.classList.remove('animate-shake');
      void el?.offsetWidth;
      el?.classList.add('animate-shake');
    }
    prev.current = state;
  }, [state]);
  const s = STATE[state];
  return (
    <div className="grid gap-1.5">
      <button
        ref={ref}
        type="button"
        role="radio"
        aria-checked={state !== 'idle'}
        disabled={disabled}
        onClick={onSelect}
        className={cn(
          'motion-state flex min-h-touch w-full items-center gap-2.5 rounded-lg border-[length:var(--bw-strong)] px-3 py-2.5 text-start text-base transition-colors',
          s.box,
          'disabled:cursor-default',
        )}
      >
        <span className={cn('grid size-6 shrink-0 place-items-center rounded-sm border-[length:var(--bw-strong)] text-xs font-semibold', s.key)}>
          {state === 'correct' ? <Check className="size-3.5" aria-hidden="true" /> : state === 'wrong' ? <X className="size-3.5" aria-hidden="true" /> : letter}
        </span>
        <span className="flex-1"><IsoNode>{children}</IsoNode></span>
        {state === 'correct' && <span className="sr-only">תשובה נכונה</span>}
        {state === 'wrong' && <span className="sr-only">תשובה שגויה</span>}
      </button>
      {explanation && (state === 'correct' || state === 'wrong') && (
        <p role="status" className={cn('ps-9 text-sm', state === 'correct' ? 'text-ok-ink' : 'text-bad-ink')}>
          <IsoNode>{explanation}</IsoNode>
        </p>
      )}
    </div>
  );
}

export type CalloutKind = 'tip' | 'trap' | 'interview' | 'repo';

const CALLOUT: Record<CalloutKind, { title: string; box: string; icon: ReactNode }> = {
  tip: { title: 'טיפ', box: 'border-pri bg-pri-s', icon: <Lightbulb className="size-4.5" /> },
  trap: { title: 'מלכודת נפוצה', box: 'border-warn bg-warn-s', icon: <TriangleAlert className="size-4.5" /> },
  interview: { title: 'בראיון', box: 'border-vio bg-s2', icon: <MessageSquareQuote className="size-4.5" /> },
  repo: { title: 'מהפרויקט', box: 'border-ok bg-ok-s', icon: <Package className="size-4.5" /> },
};

/**
 * One of four fixed boxes used in every lesson: tip, trap, interview, repo.
 * A colour bar on the side where reading starts, and always a title in words.
 */
export function Callout({ kind, title, children, className }: { kind: CalloutKind; title?: string; children: ReactNode; className?: string }) {
  const c = CALLOUT[kind];
  return (
    <aside className={cn('flex gap-2.5 rounded-lg border-s-3 p-3 text-sm', c.box, className)} aria-label={title ?? c.title}>
      <span aria-hidden="true" className="mt-0.5 shrink-0 text-t2">
        {c.icon}
      </span>
      <div className="min-w-0">
        <b className="block font-semibold">{title ?? c.title}</b>
        <IsoNode>{children}</IsoNode>
      </div>
    </aside>
  );
}
