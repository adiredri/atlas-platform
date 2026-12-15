import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Dialog as D, VisuallyHidden } from 'radix-ui';
import { Search } from 'lucide-react';
import { cn } from './cn';
import { useDevice, usePortalContainer } from './device';
import { useRestoreFocus } from './Modal';
import type { SearchProvider, SearchResult } from './search';

interface Group {
  provider: SearchProvider;
  results: SearchResult[];
}

/**
 * ⌘K / "/" search over terms, tools, lessons, tables and problems, in grouped results.
 * Features add themselves through a SearchProvider; the palette knows nothing about content.
 */
export function CommandPalette({
  open,
  onOpenChange,
  providers,
  onSelect,
  onMiss,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  providers: SearchProvider[];
  onSelect: (result: SearchResult) => void;
  /** called once a typed query (2+ letters) has been still for a moment and matched nothing */
  onMiss?: (query: string) => void;
}) {
  const container = usePortalContainer();
  const device = useDevice();
  const [query, setQuery] = useState('');
  /** the groups and the query they answer travel together, so one render never mixes new text with old results */
  const [shown, setShown] = useState<{ query: string; groups: Group[] }>({ query: '', groups: [] });
  const groups = shown.groups;
  const [active, setActive] = useState(0);
  const focus = useRestoreFocus();
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const missTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Enter pressed before the results catch up with the typed text waits for them, instead of opening a stale result */
  const enterPending = useRef(false);
  const onMissRef = useRef(onMiss);
  useEffect(() => {
    onMissRef.current = onMiss;
  }, [onMiss]);

  const ordered = useMemo(() => [...providers].sort((a, b) => (a.order ?? 50) - (b.order ?? 50)), [providers]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    Promise.all(
      ordered.map(async (provider) => {
        try {
          return { provider, results: await provider.search(query) };
        } catch {
          return { provider, results: [] as SearchResult[] };
        }
      }),
    ).then((all) => {
      if (cancelled) return;
      const found = all.filter((g) => g.results.length > 0);
      setShown({ query, groups: found });
      setActive(0);
      if (found.length === 0 && query.trim().length >= 2) {
        // wait a beat: a person still typing has not "missed" anything yet
        missTimer.current = setTimeout(() => onMissRef.current?.(query.trim()), 1200);
      }
    });
    return () => {
      cancelled = true;
      clearTimeout(missTimer.current);
    };
  }, [open, query, ordered]);

  const flat = useMemo(() => groups.flatMap((g) => g.results), [groups]);
  /** index of each group's first result within `flat`, so options keep one running number across groups */
  const offsets = useMemo(() => groups.map((_, gi) => groups.slice(0, gi).reduce((n, g) => n + g.results.length, 0)), [groups]);
  const optionId = (i: number) => `${listId}-opt-${i}`;

  useEffect(() => {
    listRef.current?.querySelector(`[id="${optionId(active)}"]`)?.scrollIntoView?.({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const choose = (r: SearchResult | undefined) => {
    if (!r) return;
    enterPending.current = false;
    onOpenChange(false);
    onSelect(r);
  };

  useEffect(() => {
    if (!enterPending.current || shown.query !== query) return;
    enterPending.current = false;
    choose(shown.groups[0]?.results[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  const abs = container ? 'absolute' : 'fixed';

  return (
    <D.Root
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setQuery('');
          enterPending.current = false;
        }
        onOpenChange(o);
      }}
    >
      <D.Portal container={container}>
        <D.Overlay className={cn(abs, 'inset-0 z-40 animate-fade-in bg-scrim data-[state=closed]:animate-fade-out')} />
        <D.Content
          dir="rtl"
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            focus.onOpenAutoFocus();
            e.preventDefault();
            (e.currentTarget as HTMLElement).querySelector('input')?.focus();
          }}
          onCloseAutoFocus={focus.onCloseAutoFocus}
          className={cn(
            abs,
            'z-50 flex flex-col overflow-hidden border border-bd bg-glass shadow-2 backdrop-blur-glass backdrop-saturate-150',
            'animate-dialog-in data-[state=closed]:animate-dialog-out',
            device === 'phone'
              ? 'inset-x-0 top-0 max-h-sheet-full rounded-b-xl'
              : 'start-1/2 top-[12vh] max-h-[70vh] w-full max-w-palette -translate-x-1/2 rounded-xl rtl:translate-x-1/2',
          )}
        >
          <VisuallyHidden.Root>
            <D.Title>חיפוש באטלס</D.Title>
          </VisuallyHidden.Root>
          <div className="flex items-center gap-2.5 border-b border-bd px-3.5 safe-pt">
            <Search className="size-4.5 shrink-0 text-t2" aria-hidden="true" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={flat.length ? optionId(active) : undefined}
              aria-autocomplete="list"
              aria-label="חיפוש מונח, כלי, שיעור, טבלה או בעיה"
              placeholder="חיפוש מונח, כלי, שיעור, טבלה או בעיה"
              className="h-touch min-w-0 flex-1 border-0 bg-transparent text-md outline-none placeholder:text-t2 focus-visible:shadow-none lg:h-12"
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActive((a) => (flat.length ? (a + 1) % flat.length : 0));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActive((a) => (flat.length ? (a - 1 + flat.length) % flat.length : 0));
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  if (shown.query !== query) enterPending.current = true;
                  else choose(flat[active]);
                }
              }}
            />
            <kbd className="hidden rounded-sm border border-bd px-1.5 py-px text-xs text-t2 lg:inline">Esc</kbd>
          </div>
          <div ref={listRef} id={listId} role="listbox" aria-label="תוצאות" className="overflow-y-auto p-1.5">
            {flat.length === 0 && (
              <p className="px-3 py-6 text-center text-sm text-t2" role="status">
                לא נמצאו תוצאות. נסה באנגלית, או חפש לפי תחום.
              </p>
            )}
            {groups.map((g, gi) => (
              <div key={g.provider.id} role="group" aria-label={g.provider.group} className="mb-1">
                <div className="px-2.5 pt-2 pb-1 text-xs font-semibold tracking-label text-t2">{g.provider.group}</div>
                {g.results.map((r, ri) => {
                  const i = offsets[gi]! + ri;
                  return (
                    <div
                      key={r.id}
                      id={optionId(i)}
                      role="option"
                      aria-selected={i === active}
                      onMouseMove={() => setActive(i)}
                      onClick={() => choose(r)}
                      className={cn(
                        'flex min-h-touch cursor-pointer items-center gap-2.5 rounded-sm px-2.5 py-2 lg:min-h-ctl',
                        i === active && 'bg-pri-s',
                      )}
                    >
                      {r.icon && <span className="shrink-0 text-t2 [&_svg]:size-4.5">{r.icon}</span>}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-base text-t1">{r.title}</span>
                        {r.subtitle && <span className="block truncate text-sm text-t2">{r.subtitle}</span>}
                      </span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
