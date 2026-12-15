import { useState } from 'react';
import { Bookmark as BookmarkIcon, BookmarkCheck, NotebookPen } from 'lucide-react';
import { AppLink, Button } from '@/ui';
import { MAX_NOTE, noteProblem, useNotes, type RefKind } from './lib/notes';

/**
 * A bookmark button and a private note for one lesson, problem or term. Mounted at the foot of lesson pages (and usable
 * anywhere else). Signed-out visitors get a short pointer to sign in instead: notes live in the account.
 */
export function NoteTools({ kind, refId }: { kind: RefKind; refId: string }) {
  const n = useNotes({ kind, id: refId });
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!n.signedIn) {
    return (
      <p className="text-sm text-t2">
        <AppLink to="/login" className="font-semibold text-pri-ink">
          התחברו
        </AppLink>{' '}
        כדי לשמור סימנייה והערה פרטית.
      </p>
    );
  }
  const bookmark = n.bookmarks.find((b) => !b.anchor);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch {
      setError('השמירה נכשלה. נסו שוב.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-label="סימנייה והערות" className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant={bookmark ? 'primary' : 'secondary'} size="sm" disabled={busy} aria-pressed={Boolean(bookmark)} onClick={() => void run(() => n.toggleBookmark(kind, refId, bookmark))} icon={bookmark ? <BookmarkCheck className="size-4" aria-hidden="true" /> : <BookmarkIcon className="size-4" aria-hidden="true" />}>
          {bookmark ? 'בסימניות. לחצו להסרה' : 'שמור בסימניות'}
        </Button>
        <AppLink to="/progress/notes" className="text-sm font-semibold text-pri-ink">
          כל ההערות שלי
        </AppLink>
      </div>
      {n.notes.map((x) => (
        <p key={x.id} className="whitespace-pre-line rounded-md bg-s2 px-3 py-2 text-sm">
          {x.body}
        </p>
      ))}
      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const p = noteProblem(text, refId);
          if (p) return setError(p);
          void run(async () => {
            await n.addNote(kind, refId, text);
            setText('');
          });
        }}
      >
        <label htmlFor={`note-${kind}-${refId}`} className="text-sm font-semibold">
          הערה פרטית
        </label>
        <textarea
          id={`note-${kind}-${refId}`}
          value={text}
          maxLength={MAX_NOTE}
          rows={3}
          onChange={(e) => setText(e.target.value)}
          className="min-h-20 w-full rounded-md border border-bd bg-s2 p-3 text-base text-t1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pri"
        />
        {error && (
          <p role="alert" className="text-xs font-semibold text-bad-ink">
            {error}
          </p>
        )}
        <div>
          <Button type="submit" size="sm" loading={busy} icon={<NotebookPen className="size-4" aria-hidden="true" />}>
            שמור הערה
          </Button>
        </div>
      </form>
    </section>
  );
}
