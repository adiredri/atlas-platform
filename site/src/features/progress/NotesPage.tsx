import { useMemo, useState } from 'react';
import { BookmarkX } from 'lucide-react';
import { AppLink, Badge, Button, EmptyState, IsoNode, SkeletonBlock } from '@/ui';
import { AreaPage, PROGRESS_NAV, Panel, Section } from './Frame';
import { useIndex } from './hooks';
import { KIND_HE, MAX_NOTE, hrefOf, noteProblem, useNotes, type Note } from './lib/notes';
import { SignInNotice } from './parts';

function NoteRow({ note, title, onSave, onDelete }: { note: Note; title: string; onSave: (id: number, body: string) => Promise<void>; onDelete: (id: number) => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note.body);
  const [error, setError] = useState<string | null>(null);
  return (
    <li className="grid gap-2 rounded-md border border-bd bg-s1 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="brand">{KIND_HE[note.ref_kind]}</Badge>
        <AppLink to={hrefOf(note.ref_kind, note.ref_id)} className="min-w-0 flex-1 text-sm font-semibold text-pri-ink">
          <IsoNode>{title}</IsoNode>
        </AppLink>
      </div>
      {editing ? (
        <div className="grid gap-2">
          <textarea
            aria-label="עריכת הערה"
            value={text}
            maxLength={MAX_NOTE}
            rows={4}
            onChange={(e) => setText(e.target.value)}
            className="w-full rounded-md border border-bd bg-s2 p-3 text-base text-t1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pri"
          />
          {error && (
            <p role="alert" className="text-xs font-semibold text-bad-ink">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={() => {
                const p = noteProblem(text, note.ref_id);
                if (p) return setError(p);
                void onSave(note.id, text).then(
                  () => setEditing(false),
                  () => setError('השמירה נכשלה'),
                );
              }}
            >
              שמור
            </Button>
            <Button size="sm" variant="quiet" onClick={() => (setText(note.body), setEditing(false))}>
              ביטול
            </Button>
          </div>
        </div>
      ) : (
        <>
          <p className="whitespace-pre-line text-sm">{note.body}</p>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
              עריכה
            </Button>
            <Button size="sm" variant="danger" onClick={() => void onDelete(note.id)}>
              מחיקה
            </Button>
          </div>
        </>
      )}
    </li>
  );
}

export default function NotesPage() {
  const n = useNotes();
  const index = useIndex();
  const titles = useMemo(() => new Map(index.status === 'ready' ? index.data.lessons.map((l) => [l.id, l.title_he]) : []), [index]);
  const nameOf = (id: string) => titles.get(id) ?? id;
  let body;
  if (!n.signedIn) {
    body = (
      <>
        <SignInNotice />
        <EmptyState icon={<BookmarkX />} title="סימניות והערות נשמרות בחשבון" hint="ההערות פרטיות: רק אתם רואים אותן, בכל מכשיר." />
      </>
    );
  } else if (n.status === 'loading') body = <SkeletonBlock lines={5} />;
  else if (n.status === 'error') body = <EmptyState icon={<BookmarkX />} title="לא הצלחנו לטעון" hint="בדקו את החיבור ונסו שוב." action={<Button onClick={n.refresh}>נסה שוב</Button>} />;
  else if (n.bookmarks.length === 0 && n.notes.length === 0)
    body = <EmptyState icon={<BookmarkX />} title="עוד אין סימניות או הערות" hint="בתחתית כל שיעור יש כפתור לסימנייה ותיבה להערה פרטית." />;
  else
    body = (
      <>
        <Section id="bm" title="סימניות">
          {n.bookmarks.length === 0 ? (
            <p className="text-sm text-t2">אין סימניות.</p>
          ) : (
            <ul className="m-0 grid list-none gap-2 p-0">
              {n.bookmarks.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center gap-2 rounded-md border border-bd bg-s1 px-3 py-2.5">
                  <Badge tone="brand">{KIND_HE[b.ref_kind]}</Badge>
                  <AppLink to={hrefOf(b.ref_kind, b.ref_id)} className="min-w-0 flex-1 text-sm font-semibold text-pri-ink">
                    <IsoNode>{nameOf(b.ref_id)}</IsoNode>
                  </AppLink>
                  <Button size="sm" variant="quiet" onClick={() => void n.toggleBookmark(b.ref_kind, b.ref_id, b)}>
                    הסר
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section id="notes" title="הערות">
          {n.notes.length === 0 ? (
            <p className="text-sm text-t2">אין הערות.</p>
          ) : (
            <ul className="m-0 grid list-none gap-2 p-0">
              {n.notes.map((x) => (
                <NoteRow key={x.id} note={x} title={nameOf(x.ref_id)} onSave={n.editNote} onDelete={n.removeNote} />
              ))}
            </ul>
          )}
        </Section>
      </>
    );
  return (
    <AreaPage title="סימניות והערות" lead="הדברים ששמרתם והערות פרטיות, בכל מכשיר." nav={PROGRESS_NAV} navLabel="דפי ההתקדמות">
      <Panel className="text-sm text-t2">סימנייה והערה מוסיפים בתחתית כל שיעור.</Panel>
      {body}
    </AreaPage>
  );
}
