import { useCallback, useEffect, useMemo, useState } from 'react';
import { Combine, FileText, Inbox, RefreshCw, Split } from 'lucide-react';
import { AppLink, Button, Chip, EmptyState, Ltr, Skeleton, UserText, cn, useToast } from '@/ui';
import { ApiError } from '@/platform/api';
import { useAuth } from '@/platform/auth/store';
import { gapAdmin } from './adminApi';
import { DecideDialog, EntryDialog, ExportDialog } from './AdminDialogs';
import {
  KINDS,
  KIND_LABEL,
  PRIORITY_LABEL,
  STATUS_LABEL,
  groupInbox,
  type GapKind,
  type GapStatus,
  type InboxGroup,
  type InboxItem,
} from './model';
import { STATUS_TONE, linkOf, when } from './NoteCard';
import { useIsAdmin } from './useIsAdmin';

type Filter = 'open' | Exclude<GapStatus, 'draft'> | 'all';
const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'open', label: 'פתוחים' },
  { id: 'sent', label: STATUS_LABEL.sent },
  { id: 'in_progress', label: STATUS_LABEL.in_progress },
  { id: 'added', label: STATUS_LABEL.added },
  { id: 'rejected', label: STATUS_LABEL.rejected },
  { id: 'all', label: 'הכול' },
];

export default function AdminInbox() {
  const auth = useAuth();
  const isAdmin = useIsAdmin();
  const toast = useToast();
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('open');
  const [kind, setKind] = useState<GapKind | 'all'>('all');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [decide, setDecide] = useState<{ group: InboxGroup; mode: 'added' | 'rejected'; ref?: string } | null>(null);
  const [entry, setEntry] = useState<InboxGroup | null>(null);
  const [exporting, setExporting] = useState(false);

  const [round, setRound] = useState(0);
  const load = useCallback(() => setRound((n) => n + 1), []);
  useEffect(() => {
    if (!isAdmin) return;
    let live = true;
    gapAdmin
      .list()
      .then((list) => {
        if (!live) return;
        setItems(list);
        setError(null);
      })
      .catch((e: unknown) => {
        if (!live) return;
        setItems([]);
        setError(e instanceof ApiError ? e.messageHe : 'הטעינה נכשלה.');
      });
    return () => {
      live = false;
    };
  }, [isAdmin, round]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = groupInbox(items ?? []);
    return all.filter((g) => {
      const everyone = [g.head, ...g.members];
      if (filter === 'open' ? g.head.status !== 'sent' && g.head.status !== 'in_progress' : filter !== 'all' && g.head.status !== filter) return false;
      if (kind !== 'all' && g.head.kind !== kind) return false;
      if (q && !everyone.some((i) => `${i.text} ${i.quote ?? ''} ${i.page_ref ?? ''} ${i.username}`.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [items, filter, kind, query]);

  async function run(action: () => Promise<unknown>, done: string) {
    try {
      await action();
      toast.show({ title: done });
      load();
    } catch (e) {
      toast.show({ title: 'הפעולה נכשלה', description: e instanceof ApiError ? e.messageHe : undefined });
    }
  }

  const setStatus = (g: InboxGroup, status: Exclude<GapStatus, 'draft'>) => run(() => gapAdmin.setStatus(g.head.id, status), `הסטטוס עודכן: ${STATUS_LABEL[status]}`);

  async function mergePicked() {
    const chosen = groups.filter((g) => picked.has(g.head.id));
    const [target, ...rest] = chosen;
    if (!target || rest.length === 0) return;
    await run(() => gapAdmin.merge(rest.flatMap((g) => [g.head.id, ...g.members.map((m) => m.id)]), target.head.id), 'הפריטים אוחדו');
    setPicked(new Set());
  }

  if (auth.status === 'loading') return <Skeleton className="mx-auto my-6 h-64 max-w-3xl" />;
  if (auth.status !== 'authed' || !isAdmin) {
    return (
      <div className="mx-auto max-w-2xl py-6">
        <EmptyState icon={<Inbox />} title="אין הרשאה" hint="התיבה הזו שמורה למנהל האתר." action={<AppLink to="/me/notebook">למחברת שלי</AppLink>} />
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-3xl gap-5 py-6">
      <header className="grid gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="m-0 flex items-center gap-2 text-2xl font-bold text-t1">
            <Inbox className="size-6" aria-hidden="true" />
            תיבת נכנסים: מחברת חסרים
          </h1>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={<RefreshCw className="size-4" />} onClick={load}>רענון</Button>
            <Button variant="secondary" icon={<FileText className="size-4" />} onClick={() => setExporting(true)} disabled={groups.length === 0}>ייצוא ל-Markdown</Button>
          </div>
        </div>
        <p className="m-0 text-t2">פניות שנשלחו, מקובצות כשהן דומות. סמן כמה קבוצות כדי לאחד אותן, או אשר איחוד מוצע.</p>
      </header>

      <section aria-label="סינון" className="grid gap-3">
        <div role="group" aria-label="סטטוס" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                'motion-press min-h-touch rounded-full border px-3.5 text-sm font-semibold transition-colors lg:min-h-ctl',
                filter === f.id ? 'border-pri bg-pri-s text-pri-ink' : 'border-bd bg-s1 text-t1 hover:bg-s2',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="חיפוש בתיבה"
            placeholder="חיפוש בתיבה"
            className="h-touch min-w-0 flex-1 rounded-md border border-bd bg-s2 px-3 text-base text-t1 placeholder:text-t2 lg:h-ctl"
          />
          <label htmlFor="ib-kind" className="sr-only">סוג</label>
          <select id="ib-kind" value={kind} onChange={(e) => setKind(e.target.value as GapKind | 'all')} className="h-touch rounded-md border border-bd bg-s2 px-3 text-base text-t1 lg:h-ctl">
            <option value="all">כל הסוגים</option>
            {KINDS.map((k) => (
              <option key={k} value={k}>{KIND_LABEL[k]}</option>
            ))}
          </select>
          <Button icon={<Combine className="size-4" />} variant="secondary" disabled={picked.size < 2} onClick={() => void mergePicked()}>
            אחד נבחרים ({picked.size})
          </Button>
        </div>
      </section>

      {error && <p role="alert" className="m-0 rounded-md bg-bad-s p-3 text-sm text-bad-ink">{error}</p>}
      {items === null ? (
        <Skeleton className="h-48" />
      ) : groups.length === 0 ? (
        <EmptyState icon={<Inbox />} title="התיבה ריקה" hint="אין פניות שמתאימות לסינון." />
      ) : (
        <ul className="m-0 grid list-none gap-3 p-0">
          {groups.map((g) => (
            <GroupCard
              key={g.head.id}
              group={g}
              picked={picked.has(g.head.id)}
              onPick={(on) => setPicked((p) => new Set(on ? [...p, g.head.id] : [...p].filter((x) => x !== g.head.id)))}
              onStatus={(s) => void setStatus(g, s)}
              onAdded={() => setDecide({ group: g, mode: 'added' })}
              onRejected={() => setDecide({ group: g, mode: 'rejected' })}
              onEntry={() => setEntry(g)}
              onConfirm={() => void run(() => gapAdmin.merge(g.members.map((m) => m.id), g.head.id), 'האיחוד אושר')}
              onSplit={(m) => void run(() => gapAdmin.unmerge([m.id]), 'הפריט הופרד')}
            />
          ))}
        </ul>
      )}

      <DecideDialog
        key={`${decide?.group.head.id}-${decide?.mode}-${decide?.ref}`}
        group={decide?.group ?? null}
        mode={decide?.mode ?? 'added'}
        initialRef={decide?.ref}
        onClose={() => setDecide(null)}
        onSubmit={async (note, ref) => {
          if (!decide) return;
          await run(() => gapAdmin.setStatus(decide.group.head.id, decide.mode, note, ref || undefined), decide.mode === 'added' ? 'סומן כנוסף, הלומד קיבל התראה' : 'נדחה, הלומד קיבל התראה');
          setDecide(null);
        }}
      />
      <EntryDialog
        key={entry?.head.id ?? 'none'}
        group={entry}
        onClose={() => setEntry(null)}
        onCreated={(ref) => {
          if (entry) setDecide({ group: entry, mode: 'added', ref });
          setEntry(null);
        }}
      />
      <ExportDialog open={exporting} onClose={() => setExporting(false)} groups={groups} />
    </div>
  );
}

function GroupCard({
  group,
  picked,
  onPick,
  onStatus,
  onAdded,
  onRejected,
  onEntry,
  onConfirm,
  onSplit,
}: {
  group: InboxGroup;
  picked: boolean;
  onPick: (on: boolean) => void;
  onStatus: (s: Exclude<GapStatus, 'draft'>) => void;
  onAdded: () => void;
  onRejected: () => void;
  onEntry: () => void;
  onConfirm: () => void;
  onSplit: (m: InboxItem) => void;
}) {
  const h = group.head;
  const page = linkOf(h.page_ref);
  const people = [h, ...group.members].map((i) => i.username);
  return (
    <li className="grid gap-2.5 rounded-lg border border-bd bg-s1 p-4 shadow-1">
      <div className="flex flex-wrap items-center gap-2">
        <input type="checkbox" checked={picked} onChange={(e) => onPick(e.target.checked)} aria-label="בחר לאיחוד" className="size-5" />
        <Chip tone={STATUS_TONE[h.status]} dot>{STATUS_LABEL[h.status]}</Chip>
        <Chip>{KIND_LABEL[h.kind]}</Chip>
        <Chip>{`עדיפות ${PRIORITY_LABEL[h.priority]}`}</Chip>
        {group.members.length > 0 && <Chip tone="level">{1 + group.members.length} פניות</Chip>}
        <span className="ms-auto text-xs text-t2">{when(h.sent_at ?? h.created_at)}</span>
      </div>
      <p className="m-0 whitespace-pre-wrap text-base text-t1"><UserText>{h.text}</UserText></p>
      {h.quote && <blockquote className="m-0 border-s-[length:var(--bw-strong)] border-bd ps-3 text-sm text-t2"><UserText>{h.quote}</UserText></blockquote>}
      <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-t2">
        <span>מאת: {people.map((u, i) => (<span key={u + i}>{i > 0 && ', '}<Ltr mono>@{u}</Ltr></span>))}</span>
        {h.page_ref && <span>מתוך: {page ? <AppLink to={page}><Ltr mono>{h.page_ref}</Ltr></AppLink> : <Ltr mono>{h.page_ref}</Ltr>}</span>}
      </p>
      {h.admin_note && <p className="m-0 rounded-md bg-s2 p-2.5 text-sm"><span className="text-xs font-semibold text-t2">הערה: </span><UserText>{h.admin_note}</UserText></p>}

      {group.members.length > 0 && (
        <details className="rounded-md border border-bd p-2.5 text-sm">
          <summary className="cursor-pointer font-semibold text-t1">
            {group.confirmed ? 'פניות מאוחדות' : 'פניות דומות (הצעה לאיחוד)'} ({group.members.length})
          </summary>
          <ul className="m-0 mt-2 grid list-none gap-2 p-0">
            {group.members.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1"><UserText>{m.text}</UserText> <span className="text-xs text-t2">(<Ltr mono>@{m.username}</Ltr>)</span></span>
                {m.dup_of && <Button size="sm" variant="quiet" icon={<Split className="size-4" />} onClick={() => onSplit(m)}>הפרד</Button>}
              </li>
            ))}
          </ul>
          {!group.confirmed && <Button size="sm" className="mt-2" onClick={onConfirm}>אשר איחוד</Button>}
        </details>
      )}

      <div className="flex flex-wrap gap-2">
        {h.status !== 'in_progress' && <Button size="sm" variant="secondary" onClick={() => onStatus('in_progress')}>בטיפול</Button>}
        {h.status !== 'added' && <Button size="sm" onClick={onAdded}>נוסף לאתר</Button>}
        <Button size="sm" variant="secondary" onClick={onEntry}>הפוך לרשומה</Button>
        {h.status !== 'rejected' && <Button size="sm" variant="danger" onClick={onRejected}>דחה</Button>}
        {h.status !== 'sent' && <Button size="sm" variant="quiet" onClick={() => onStatus('sent')}>החזר לממתין</Button>}
      </div>
    </li>
  );
}
