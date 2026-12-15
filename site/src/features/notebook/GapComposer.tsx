import { useId, useState } from 'react';
import { NotebookPen, Quote, Send, X } from 'lucide-react';
import { Button, Ltr, SegmentedControl, UserText, cn, useToast } from '@/ui';
import { Dialog } from '@/features/prefs/Dialog';
import type { GapContext } from './context';
import { KINDS, KIND_LABEL, MAX_TEXT, PRIORITIES, PRIORITY_LABEL, textProblem, type GapKind, type GapPriority } from './model';
import { useNotebook, addNote } from './store';

const KIND_HINT: Record<GapKind, string> = {
  term: 'מונח שלא הוסבר',
  topic: 'נושא שלא קיים באתר',
  unclear: 'שיעור או הסבר שלא הבנתי',
  idea: 'רעיון לשיפור',
  bug: 'משהו לא עובד',
};

/** The "חסר לי כאן" dialog. The context (page, heading, selected text) is attached by whoever opens it. */
export function GapComposer({
  open,
  onOpenChange,
  context,
  initial,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  context: GapContext;
  initial?: { kind?: GapKind; text?: string };
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="חסר לי כאן" description="רשום מה חסר, ונשלים יחד">
      {/* remounted per opening so the form always starts fresh with the right context */}
      {open && <ComposerForm key={context.page_ref + (context.quote ?? '')} context={context} initial={initial} onDone={() => onOpenChange(false)} />}
    </Dialog>
  );
}

function ComposerForm({ context, initial, onDone }: { context: GapContext; initial?: { kind?: GapKind; text?: string }; onDone: () => void }) {
  const toast = useToast();
  const { userId } = useNotebook();
  const [kind, setKind] = useState<GapKind>(initial?.kind ?? 'term');
  const [text, setText] = useState(initial?.text ?? '');
  const [priority, setPriority] = useState<GapPriority>('medium');
  const [quote, setQuote] = useState(context.quote);
  const [error, setError] = useState<string | null>(null);
  const areaId = useId();
  const errId = useId();

  function save(send: boolean) {
    const problem = textProblem(text);
    if (problem) return setError(problem);
    addNote({ kind, text, priority, page_ref: context.page_ref, quote, send });
    toast.show({ title: send ? 'נשלח' : 'נשמר כטיוטה', description: send ? 'תודה, זה במחברת שלך ומחכה לסקירה.' : 'אפשר לערוך ולשלוח מאוחר יותר ב"המחברת שלי".' });
    onDone();
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save(true);
      }}
    >
      <div className="grid gap-1.5 rounded-md border border-bd bg-s2 p-3 text-sm">
        <span className="text-xs font-semibold text-t2">מצורף אוטומטית</span>
        <span className="font-semibold text-t1">{context.title || 'אטלס הדאטה'}</span>
        {context.page_ref && <Ltr mono className="text-xs text-t2">{context.page_ref}</Ltr>}
        {context.heading && <span className="text-t2">ליד הכותרת: <UserText>{context.heading}</UserText></span>}
        {quote && (
          <div className="flex items-start gap-2 rounded-sm border-s-[length:var(--bw-strong)] border-pri bg-s1 p-2">
            <Quote className="mt-0.5 size-4 shrink-0 text-t2" aria-hidden="true" />
            <span className="min-w-0 flex-1 text-t1"><UserText>{quote}</UserText></span>
            <button type="button" aria-label="הסר את הציטוט" onClick={() => setQuote(null)} className="grid size-8 shrink-0 place-items-center rounded-sm border-0 bg-transparent text-t2 hover:bg-s2">
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      <fieldset className="m-0 grid gap-1.5 border-0 p-0">
        <legend className="mb-1 p-0 text-sm font-semibold text-t1">מה חסר?</legend>
        <div role="radiogroup" aria-label="סוג" className="flex flex-wrap gap-2">
          {KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={cn(
                'motion-press min-h-touch rounded-full border px-3.5 text-sm font-semibold transition-colors lg:min-h-ctl',
                kind === k ? 'border-pri bg-pri-s text-pri-ink' : 'border-bd bg-s1 text-t1 hover:bg-s2',
              )}
            >
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
        <span className="text-xs text-t2">{KIND_HINT[kind]}</span>
      </fieldset>

      <div className="grid gap-1.5">
        <label htmlFor={areaId} className="text-sm font-semibold text-t1">פירוט</label>
        <textarea
          id={areaId}
          value={text}
          onChange={(e) => {
            setText(e.target.value.slice(0, MAX_TEXT));
            setError(null);
          }}
          rows={4}
          maxLength={MAX_TEXT}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errId : undefined}
          placeholder="למשל: מה זה watermark ולמה צריך אותו?"
          className="min-h-24 w-full resize-y rounded-md border border-bd bg-s2 p-3 text-base text-t1 placeholder:text-t2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pri"
        />
        <div className="flex items-center justify-between gap-2 text-xs text-t2">
          <span id={errId} role="alert" className="font-semibold text-bad-ink">{error}</span>
          <span aria-live="off">{text.length}/{MAX_TEXT}</span>
        </div>
      </div>

      <div className="grid gap-1.5">
        <span className="text-sm font-semibold text-t1">עדיפות</span>
        <SegmentedControl
          label="עדיפות"
          items={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))}
          value={priority}
          onValueChange={(v) => setPriority(v as GapPriority)}
          className="w-full"
        />
      </div>

      {!userId && <p className="m-0 text-xs text-t2">אתה לא מחובר. הפריט נשמר במכשיר, ויישלח אחרי שתתחבר.</p>}

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" icon={<NotebookPen className="size-4" />} onClick={() => save(false)}>
          שמור כטיוטה
        </Button>
        <Button type="submit" icon={<Send className="size-4" />}>
          שלח
        </Button>
      </div>
    </form>
  );
}
