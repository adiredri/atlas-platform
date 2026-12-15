import { useMemo, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { Button, Callout, Ltr, UserText, useToast } from '@/ui';
import { Dialog } from '@/features/prefs/Dialog';
import { KIND_LABEL, glossaryStub, termIdOf, toMarkdown, type InboxGroup } from './model';

const field = 'h-touch w-full rounded-md border border-bd bg-s2 px-3 text-base text-t1 lg:h-ctl';
const area = 'w-full resize-y rounded-md border border-bd bg-s2 p-3 text-base text-t1';

function Label({ id, children }: { id: string; children: React.ReactNode }) {
  return <label htmlFor={id} className="text-sm font-semibold text-t1">{children}</label>;
}

/** Copies text and tells the person; falls back to selecting when the clipboard is blocked. */
export function useCopy() {
  const toast = useToast();
  return async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.show({ title: 'הועתק' });
    } catch {
      toast.show({ title: 'ההעתקה נחסמה', description: 'סמן את הטקסט והעתק ידנית.' });
    }
  };
}

/** A decision with a note: "added" (with the link to what was created) or "rejected" (with the reason). */
export function DecideDialog({
  group,
  mode,
  initialRef,
  onClose,
  onSubmit,
}: {
  group: InboxGroup | null;
  mode: 'added' | 'rejected';
  initialRef?: string;
  onClose: () => void;
  onSubmit: (note: string, ref: string) => Promise<void>;
}) {
  const [note, setNote] = useState('');
  const [ref, setRef] = useState(initialRef ?? '');
  const [busy, setBusy] = useState(false);
  const count = group ? 1 + group.members.length : 0;
  return (
    <Dialog open={!!group} onOpenChange={(o) => !o && onClose()} title={mode === 'added' ? 'נוסף לאתר' : 'דחיית הפריט'} description={count > 1 ? `ההחלטה תחול על ${count} פניות` : undefined}>
      {group && (
        <form
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await onSubmit(note, ref);
            } finally {
              setBusy(false);
            }
          }}
        >
          <p className="m-0 rounded-md bg-s2 p-2.5 text-sm"><UserText>{group.head.text}</UserText></p>
          <div className="grid gap-1.5">
            <Label id="d-note">{mode === 'added' ? 'הערה ללומד (לא חובה)' : 'למה לא? (הלומד יראה)'}</Label>
            <textarea id="d-note" className={area} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {mode === 'added' && (
            <div className="grid gap-1.5">
              <Label id="d-ref">קישור למה שנוצר, נתיב באתר (לא חובה)</Label>
              <input id="d-ref" dir="ltr" className={field} placeholder="/term/watermark" value={ref} onChange={(e) => setRef(e.target.value)} />
              <span className="text-xs text-t2">הלומד יקבל התראה עם הקישור הזה.</span>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>ביטול</Button>
            <Button type="submit" loading={busy} variant={mode === 'added' ? 'primary' : 'danger'}>{mode === 'added' ? 'סמן כנוסף' : 'דחה'}</Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

/** "Turn into an entry": a glossary stub file for a term, or a task for a new lesson / fix for everything else. */
export function EntryDialog({ group, onClose, onCreated }: { group: InboxGroup | null; onClose: () => void; onCreated: (ref: string) => void }) {
  const copy = useCopy();
  const head = group?.head;
  const [en, setEn] = useState('');
  const [he, setHe] = useState('');
  const id = termIdOf(en);
  const isTerm = head?.kind === 'term';
  const stub = useMemo(() => (head && isTerm && id ? glossaryStub({ id, en: en.trim(), he: he.trim() || en.trim(), asked: head.text }) : ''), [head, isTerm, id, en, he]);
  const task = head
    ? [`### ${KIND_LABEL[head.kind]}`, '', head.text, head.quote ? `\n> ${head.quote}` : '', head.page_ref ? `\nעמוד: \`${head.page_ref}\`` : ''].join('\n').trim()
    : '';
  const text = isTerm ? stub : task;
  const file = `course/glossary/terms/${id || '<id>'}.yaml`;
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `${id || 'task'}.${isTerm ? 'yaml' : 'md'}` });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <Dialog open={!!group} onOpenChange={(o) => !o && onClose()} title="הפוך לרשומה" description={isTerm ? 'יוצר הצעה לקובץ מונח במילון (סטטוס stub)' : 'יוצר משימה לכתיבה'}>
      {head && (
        <div className="grid gap-4">
          <p className="m-0 rounded-md bg-s2 p-2.5 text-sm"><UserText>{head.text}</UserText></p>
          {isTerm && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label id="e-en">שם באנגלית</Label>
                <input id="e-en" dir="ltr" className={field} value={en} onChange={(e) => setEn(e.target.value)} placeholder="Watermark" />
              </div>
              <div className="grid gap-1.5">
                <Label id="e-he">שם בעברית</Label>
                <input id="e-he" className={field} value={he} onChange={(e) => setHe(e.target.value)} placeholder="סימן מים" />
              </div>
              <p className="m-0 text-xs text-t2 sm:col-span-2">הקובץ: <Ltr mono>{file}</Ltr></p>
            </div>
          )}
          {isTerm && !id ? (
            <Callout kind="tip">הקלד שם באנגלית כדי ליצור את הקובץ.</Callout>
          ) : (
            <pre dir="ltr" className="m-0 max-h-64 overflow-auto rounded-md bg-code-bg p-3 text-xs text-code-t whitespace-pre-wrap">{text}</pre>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" icon={<Download className="size-4" />} onClick={download} disabled={!text}>הורדה</Button>
            <Button variant="secondary" icon={<Copy className="size-4" />} onClick={() => void copy(text)} disabled={!text}>העתק</Button>
            {isTerm && id && (
              <Button icon={<Check className="size-4" />} onClick={() => onCreated(`/term/${id}`)}>סמן כנוסף עם קישור</Button>
            )}
          </div>
        </div>
      )}
    </Dialog>
  );
}

export function ExportDialog({ open, onClose, groups }: { open: boolean; onClose: () => void; groups: InboxGroup[] }) {
  const copy = useCopy();
  const md = useMemo(() => toMarkdown(groups), [groups]);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title="ייצוא ל-Markdown" description={`${groups.length} פריטים לפי הסינון הנוכחי. הדבק את זה ל-Claude בסבב העדכון.`}>
      <div className="grid gap-3">
        <textarea readOnly dir="auto" rows={12} className={`${area} font-mono text-xs`} value={md} onFocus={(e) => e.currentTarget.select()} aria-label="הבלוק לייצוא" />
        <div className="flex justify-end">
          <Button icon={<Copy className="size-4" />} onClick={() => void copy(md)}>העתק</Button>
        </div>
      </div>
    </Dialog>
  );
}
