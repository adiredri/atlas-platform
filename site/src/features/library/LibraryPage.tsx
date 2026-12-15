import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { BookOpen, LayoutGrid, List, SearchX, TriangleAlert } from 'lucide-react';
import { Button, EmptyState, IconButton, SegmentedControl, SkeletonBlock } from '@/ui';
import { cn } from '@/ui/cn';
import { loadDomains, loadGlossary } from './data';
import { EntryCard, EntryRow } from './EntryCard';
import { useIcons } from './icons';
import {
  applyFilters,
  DEFAULT_FILTERS,
  domainCounts,
  EN_LETTERS,
  filtersFromParams,
  filtersToParams,
  HE_LETTERS,
  KIND_LABEL,
  KINDS,
  letterCounts,
  prepare,
  TIER_LABEL,
  type Filters,
  type Script,
} from './model';
import { useAsync } from './useAsync';

const PAGE = 60;

function ToggleChip({ pressed, onClick, children, disabled }: { pressed: boolean; onClick: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'min-h-touch shrink-0 rounded-full border px-3 text-sm font-semibold lg:min-h-ctl-sm',
        'motion-state transition-colors disabled:opacity-40',
        pressed ? 'border-transparent bg-pri-s text-pri-ink' : 'border-bd bg-s1 text-t2 hover:text-t1',
      )}
    >
      {children}
    </button>
  );
}

function LetterButton({ letter, count, pressed, onClick, latin }: { letter: string; count: number; pressed: boolean; onClick: () => void; latin: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={`${letter}, ${count} ערכים`}
      disabled={count === 0 && !pressed}
      onClick={onClick}
      className={cn(
        'grid min-h-touch min-w-touch shrink-0 place-items-center rounded-md border text-sm font-semibold lg:min-h-ctl-sm lg:min-w-ctl-sm',
        'motion-state transition-colors disabled:opacity-35',
        latin && 'font-latin',
        pressed ? 'border-transparent bg-pri-s text-pri-ink' : 'border-bd bg-s1 text-t2 hover:text-t1',
      )}
    >
      {letter}
    </button>
  );
}

export default function LibraryPage() {
  const [tick, setTick] = useState(0);
  const glossary = useAsync(`glossary:${tick}`, async () => ({ terms: await loadGlossary(), domains: await loadDomains() }));
  const icons = useIcons();
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => filtersFromParams(params), [params]);
  const [shown, setShown] = useState({ key: '', n: PAGE });
  const items = useMemo(() => (glossary.status === 'ready' ? prepare(glossary.value.terms) : []), [glossary]);

  const set = (patch: Partial<Filters>) => {
    setParams(filtersToParams({ ...filters, ...patch }), { replace: true });
  };

  if (glossary.status === 'loading') return <SkeletonBlock lines={8} className="py-6" onRetry={() => setTick((n) => n + 1)} />;
  if (glossary.status === 'failed')
    return <EmptyState icon={<TriangleAlert />} title="לא הצלחנו לטעון את המילון" hint="בדקו את החיבור ונסו שוב." action={<Button onClick={() => setTick((n) => n + 1)}>נסה שוב</Button>} />;

  const { terms, domains } = glossary.value;
  if (terms.length === 0) return <EmptyState icon={<BookOpen />} title="המילון עדיין ריק" hint="המונחים מתווספים עם כל שיעור." />;

  const visible = applyFilters(items, filters);
  const key = params.toString();
  const limit = shown.key === key ? shown.n : PAGE;
  const dirty = key !== '' && JSON.stringify(filters) !== JSON.stringify(DEFAULT_FILTERS);
  const letters: string[] = filters.script === 'he' ? HE_LETTERS : EN_LETTERS;
  const counts = letterCounts(items, filters, filters.script);
  const doms = domainCounts(items, filters, domains);
  const Row = filters.view === 'list' ? EntryRow : EntryCard;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 pb-6">
      <header className="grid gap-2">
        <h1 className="text-2xl font-semibold lg:text-3xl">מילון וספרייה</h1>
        <p className="max-w-prose text-t2">
          {terms.length} מונחים, כלים, שפות ופורמטים, בעברית ובאנגלית. חפשו לפי שם, כינוי או הגדרה, או סננו לפי אות, תחום וסוג.
        </p>
      </header>

      <section aria-label="סינון" className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-lg border border-bd bg-s1 p-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex min-w-48 flex-1 items-center">
            <span className="sr-only">חיפוש במילון</span>
            <input
              type="search"
              value={filters.q}
              onChange={(e) => set({ q: e.target.value })}
              placeholder="חיפוש: תזמור, delta, SCD..."
              className="h-touch w-full rounded-md border border-bd bg-s1 px-3 text-base text-t1 lg:h-ctl"
            />
          </label>
          <SegmentedControl
            label="מיון"
            value={filters.sort}
            onValueChange={(v) => set({ sort: v as Filters['sort'] })}
            items={[
              { value: 'popular', label: 'פופולריות' },
              { value: 'he', label: 'א-ב' },
              { value: 'en', label: 'A-Z' },
            ]}
          />
          <div className="flex gap-1" role="group" aria-label="תצוגה">
            <IconButton label="תצוגת כרטיסים" aria-pressed={filters.view === 'cards'} variant={filters.view === 'cards' ? 'secondary' : 'quiet'} onClick={() => set({ view: 'cards' })}>
              <LayoutGrid />
            </IconButton>
            <IconButton label="תצוגת רשימה" aria-pressed={filters.view === 'list'} variant={filters.view === 'list' ? 'secondary' : 'quiet'} onClick={() => set({ view: 'list' })}>
              <List />
            </IconButton>
          </div>
        </div>

        <div role="group" aria-label="סוג ערך" className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
          <ToggleChip pressed={filters.kind === 'all'} onClick={() => set({ kind: 'all' })}>
            הכל
          </ToggleChip>
          {KINDS.map((k) => (
            <ToggleChip key={k} pressed={filters.kind === k} onClick={() => set({ kind: filters.kind === k ? 'all' : k })}>
              {KIND_LABEL[k]}
            </ToggleChip>
          ))}
          <span aria-hidden="true" className="mx-1 w-px shrink-0 bg-bd" />
          {([1, 2, 3] as const).map((n) => (
            <ToggleChip key={n} pressed={filters.tier === n} onClick={() => set({ tier: filters.tier === n ? 'all' : n })}>
              {TIER_LABEL[n]}
            </ToggleChip>
          ))}
          <ToggleChip pressed={filters.inProject} onClick={() => set({ inProject: !filters.inProject })}>
            בפרויקט
          </ToggleChip>
        </div>

        <div role="group" aria-label="תחום" className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
          <ToggleChip pressed={filters.domain === 'all'} onClick={() => set({ domain: 'all' })}>
            כל התחומים
          </ToggleChip>
          {doms.map(([d, n]) => (
            <ToggleChip key={d.id} pressed={filters.domain === d.id} disabled={n === 0 && filters.domain !== d.id} onClick={() => set({ domain: filters.domain === d.id ? 'all' : d.id })}>
              {d.he} ({n})
            </ToggleChip>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            label="אלפבית"
            value={filters.script}
            onValueChange={(v) => set({ script: v as Script, letter: '' })}
            items={[
              { value: 'he', label: 'עברית' },
              { value: 'en', label: 'English' },
            ]}
          />
          <div role="group" aria-label={filters.script === 'he' ? 'אותיות בעברית' : 'אותיות באנגלית'} className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
            {letters.map((l) => (
              <LetterButton key={l} letter={l} latin={filters.script === 'en'} count={counts.get(l) ?? 0} pressed={filters.letter === l} onClick={() => set({ letter: filters.letter === l ? '' : l })} />
            ))}
          </div>
        </div>
      </section>

      <p role="status" className="text-sm text-t2">
        {visible.length === terms.length ? `${terms.length} ערכים` : `${visible.length} מתוך ${terms.length} ערכים`}
      </p>

      {visible.length === 0 ? (
        <EmptyState
          icon={<SearchX />}
          title="לא נמצא ערך שמתאים"
          hint="נסו מילה אחרת, או הסירו חלק מהסינון. אם חסר מונח, אפשר לרשום אותו במחברת הפערים."
          action={dirty ? <Button onClick={() => setParams({}, { replace: true })}>נקה סינון</Button> : undefined}
        />
      ) : (
        <>
          <ul className={cn('m-0 grid list-none gap-3 p-0', filters.view === 'list' ? 'grid-cols-[minmax(0,1fr)]' : 'sm:grid-cols-2 xl:grid-cols-3')}>
            {visible.slice(0, limit).map((t) => (
              <li key={t.id} className="flex min-w-0">
                <div className="w-full min-w-0">
                  <Row term={t} domains={domains} icons={icons} />
                </div>
              </li>
            ))}
          </ul>
          {visible.length > limit && (
            <div className="flex justify-center">
              <Button variant="secondary" onClick={() => setShown({ key, n: limit + PAGE })}>
                הצג עוד ({visible.length - limit})
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
