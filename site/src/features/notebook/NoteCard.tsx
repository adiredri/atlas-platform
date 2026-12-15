import { useState } from 'react';
import { CloudOff, ExternalLink, Pencil, Send, Trash2 } from 'lucide-react';
import { AppLink, Button, Chip, Ltr, UserText, isInternalPath, type Tone } from '@/ui';
import { KIND_LABEL, MAX_TEXT, PRIORITY_LABEL, STATUS_LABEL, textProblem, type GapNote, type GapStatus } from './model';
import { deleteNote, sendNote, updateNote } from './store';

export const STATUS_TONE: Record<GapStatus, Tone> = { draft: 'neutral', sent: 'level', in_progress: 'warn', added: 'ok', rejected: 'bad' };

export const when = (iso: string) => new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));

/** A path to open from a stored reference: only site paths count, and the #anchor is kept for the link. */
export const linkOf = (ref: string | null): string | null => (ref && isInternalPath(ref) ? ref : null);

export function NoteCard({ note }: { note: GapNote }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note.text);
  const [error, setError] = useState<string | null>(null);
  const page = linkOf(note.page_ref);
  const made = linkOf(note.resolved_ref);
  const editable = note.status === 'draft';

  function save() {
    const problem = textProblem(text);
    if (problem) return setError(problem);
    updateNote(note.id, { text });
    setEditing(false);
    setError(null);
  }

  return (
    <li className="grid gap-2.5 rounded-lg border border-bd bg-s1 p-4 shadow-1">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone={STATUS_TONE[note.status]} dot>{STATUS_LABEL[note.status]}</Chip>
        <Chip>{KIND_LABEL[note.kind]}</Chip>
        <Chip>{`עדיפות ${PRIORITY_LABEL[note.priority]}`}</Chip>
        {(note.dirty || !note.synced) && note.status !== 'added' && (
          <span className="inline-flex items-center gap-1 text-xs text-t2">
            <CloudOff className="size-3.5" aria-hidden="true" />
            ממתין לסנכרון
          </span>
        )}
        <span className="ms-auto text-xs text-t2">{when(note.created_at)}</span>
      </div>

      {editing ? (
        <div className="grid gap-1.5">
          <label className="text-sm font-semibold text-t1" htmlFor={`edit-${note.id}`}>עריכת הטיוטה</label>
          <textarea
            id={`edit-${note.id}`}
            value={text}
            rows={4}
            maxLength={MAX_TEXT}
            onChange={(e) => {
              setText(e.target.value.slice(0, MAX_TEXT));
              setError(null);
            }}
            className="w-full resize-y rounded-md border border-bd bg-s2 p-3 text-base text-t1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pri"
          />
          {error && <p role="alert" className="m-0 text-xs font-semibold text-bad-ink">{error}</p>}
        </div>
      ) : (
        <p className="m-0 whitespace-pre-wrap text-base text-t1">
          <UserText>{note.text}</UserText>
        </p>
      )}

      {note.quote && (
        <blockquote className="m-0 border-s-[length:var(--bw-strong)] border-bd ps-3 text-sm text-t2">
          <UserText>{note.quote}</UserText>
        </blockquote>
      )}

      {note.page_ref && (
        <p className="m-0 flex flex-wrap items-center gap-1.5 text-xs text-t2">
          <span>מתוך:</span>
          {page ? <AppLink to={page}><Ltr mono>{note.page_ref}</Ltr></AppLink> : <Ltr mono>{note.page_ref}</Ltr>}
        </p>
      )}

      {note.error && (
        <p role="alert" className="m-0 rounded-md bg-bad-s p-2.5 text-sm text-bad-ink">
          {note.error === 'too_many' ? 'הגעת למספר הפריטים המרבי במחברת. מחק פריטים ישנים.' : 'הפריט לא התקבל בשרת. ערוך את הטקסט ונסה שוב.'}
        </p>
      )}

      {note.admin_note && (
        <div className="grid gap-0.5 rounded-md bg-s2 p-2.5 text-sm">
          <span className="text-xs font-semibold text-t2">תגובת המנהל</span>
          <UserText>{note.admin_note}</UserText>
        </div>
      )}

      {made && (
        <AppLink to={made} className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold">
          <ExternalLink className="size-4" aria-hidden="true" />
          לפתיחת מה שנוסף
        </AppLink>
      )}

      {(editable || note.status === 'rejected') && (
        <div className="flex flex-wrap gap-2">
          {editable && !editing && (
            <>
              <Button size="sm" icon={<Send className="size-4" />} onClick={() => sendNote(note.id)}>שלח</Button>
              <Button size="sm" variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>ערוך</Button>
            </>
          )}
          {editing && (
            <>
              <Button size="sm" onClick={save}>שמור</Button>
              <Button size="sm" variant="secondary" onClick={() => { setEditing(false); setText(note.text); setError(null); }}>ביטול</Button>
            </>
          )}
          {!editing && (
            <Button size="sm" variant="danger" icon={<Trash2 className="size-4" />} onClick={() => deleteNote(note.id)}>מחק</Button>
          )}
        </div>
      )}
    </li>
  );
}
