import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { SearchX, Swords, TriangleAlert } from 'lucide-react';
import { Button, EmptyState, ProblemCard, ProgressBar, SegmentedControl, SkeletonBlock, AppLink } from '@/ui';
import { cn } from '@/ui/cn';
import { loadArenaProblems, loadTermNames } from './content';
import { prefetchPython } from './pythonHost';
import { useAsync } from './useAsync';
import { prefetchEngine } from './engineHost';
import { applyFilters, DEFAULT_FILTERS, filtersFromParams, filtersToParams, topicCounts, type Filters } from './filters';
import { DIFFICULTY_LABEL, LANG_LABEL } from './problem';
import { useProgress } from './progress';

function FilterChip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        'min-h-touch shrink-0 rounded-full border px-3 text-sm font-semibold lg:min-h-ctl-sm',
        'motion-state transition-colors',
        pressed ? 'border-transparent bg-pri-s text-pri-ink' : 'border-bd bg-s1 text-t2 hover:text-t1',
      )}
    >
      {children}
    </button>
  );
}

export default function ArenaPage() {
  const [tick, setTick] = useState(0);
  const load = useAsync(`list:${tick}`, loadArenaProblems);
  const [names, setNames] = useState<Record<string, string>>({});
  const [params, setParams] = useSearchParams();
  const progress = useProgress();
  const filters = useMemo(() => filtersFromParams(params), [params]);

  useEffect(() => {
    let live = true;
    void loadTermNames().then((n) => live && setNames(n));
    if (filters.lang === 'python') prefetchPython();
    else prefetchEngine('sqlite');
    return () => {
      live = false;
    };
  }, [filters.lang]);

  const set = (patch: Partial<Filters>) => setParams(filtersToParams({ ...filters, ...patch }), { replace: true });

  if (load.status === 'loading') return <SkeletonBlock lines={6} className="py-6" onRetry={() => setTick((n) => n + 1)} />;
  if (load.status === 'failed')
    return (
      <EmptyState icon={<TriangleAlert />} title="לא הצלחנו לטעון את השאלות" hint="בדקו את החיבור ונסו שוב." action={<Button onClick={() => setTick((n) => n + 1)}>נסה שוב</Button>} />
    );
  const all = load.value;
  const problems = all.filter((p) => p.lang === filters.lang);
  const isPy = filters.lang === 'python';
  if (all.length === 0) return <EmptyState icon={<Swords />} title="אין עדיין שאלות" hint="השאלות מתווספות עם כל שיעור." />;

  const solvedCount = problems.filter((p) => progress[p.id]?.passed).length;
  const visible = applyFilters(problems, filters, progress, names);
  const topics = topicCounts(problems);
  const nextOpen = problems.find((p) => !progress[p.id]?.passed);
  const label = (t: string) => names[t] ?? t.replace(/-/g, ' ');
  const dirty = JSON.stringify(filters) !== JSON.stringify(DEFAULT_FILTERS);

  return (
    <div className="grid gap-4 pb-6">
      <header className="grid gap-2">
        <h1 className="text-2xl font-semibold lg:text-3xl">{isPy ? 'זירת ה-Python' : 'זירת ה-SQL'}</h1>
        <p className="max-w-prose text-t2">
          {isPy
            ? 'שאלות Python בסגנון ראיון, על נתוני פרויקט העמלות: שפה, pandas וקוד הנדסי. כל שאלה רצה כאן בדפדפן, עם בדיקה אוטומטית שמסבירה מה לא תואם.'
            : 'שאלות בסגנון ראיון, על הטבלאות של פרויקט העמלות. כל שאלה רצה כאן בדפדפן, עם בדיקה אוטומטית שמסבירה מה לא תואם.'}
        </p>
        <SegmentedControl
          label="שפה"
          value={filters.lang}
          onValueChange={(v) => set({ lang: v as Filters['lang'], topic: 'all', module: 'all' })}
          items={[
            { value: 'sql', label: 'SQL' },
            { value: 'python', label: 'Python' },
          ]}
        />
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="font-semibold">
            נפתרו {solvedCount} מתוך {problems.length}
          </span>
          <ProgressBar value={problems.length ? Math.round((solvedCount / problems.length) * 100) : 0} label="התקדמות בזירה" className="w-40" />
          {nextOpen && (
            <AppLink to={`/arena/${nextOpen.id}`} className="font-semibold">
              {solvedCount === 0 ? 'התחילו משאלה 1' : `המשיכו משאלה ${nextOpen.number}`}
            </AppLink>
          )}
        </div>
      </header>

      <section aria-label="סינון" className="grid gap-3 rounded-lg border border-bd bg-s1 p-3">
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedControl
            label="רמת קושי"
            value={filters.difficulty}
            onValueChange={(v) => set({ difficulty: v as Filters['difficulty'] })}
            items={[
              { value: 'all', label: 'הכל' },
              { value: 'easy', label: DIFFICULTY_LABEL.easy },
              { value: 'medium', label: DIFFICULTY_LABEL.medium },
              { value: 'hard', label: DIFFICULTY_LABEL.hard },
            ]}
          />
          <SegmentedControl
            label="סטטוס"
            value={filters.status}
            onValueChange={(v) => set({ status: v as Filters['status'] })}
            items={[
              { value: 'all', label: 'הכל' },
              { value: 'open', label: 'לא נפתרו' },
              { value: 'done', label: 'נפתרו' },
            ]}
          />
          <FilterChip pressed={filters.interview} onClick={() => set({ interview: !filters.interview })}>
            שאלות ראיון
          </FilterChip>
          <label className="ms-auto flex min-w-48 flex-1 items-center sm:max-w-72">
            <span className="sr-only">חיפוש שאלה</span>
            <input
              type="search"
              value={filters.q}
              onChange={(e) => set({ q: e.target.value })}
              placeholder="חיפוש לפי שם או נושא"
              className="h-touch w-full rounded-md border border-bd bg-s1 px-3 text-base text-t1 lg:h-ctl"
            />
          </label>
        </div>
        <div role="group" aria-label="נושאים" className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
          <FilterChip pressed={filters.topic === 'all'} onClick={() => set({ topic: 'all' })}>
            כל הנושאים
          </FilterChip>
          {topics.map(([t, n]) => (
            <FilterChip key={t} pressed={filters.topic === t} onClick={() => set({ topic: filters.topic === t ? 'all' : t })}>
              {label(t)} ({n})
            </FilterChip>
          ))}
        </div>
      </section>

      <p role="status" className="text-sm text-t2">
        {visible.length === problems.length ? `${problems.length} שאלות` : `${visible.length} מתוך ${problems.length} שאלות`}
      </p>

      {visible.length === 0 ? (
        <EmptyState
          icon={<SearchX />}
          title="אין שאלות שמתאימות לסינון"
          hint="נסו להרחיב את הסינון."
          action={dirty ? <Button onClick={() => setParams({}, { replace: true })}>נקה סינון</Button> : undefined}
        />
      ) : (
        <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((p) => (
            <li key={p.id} className="flex">
              <ProblemCard
                className="w-full"
                title={`${p.number}. ${p.title}`}
                difficulty={p.difficulty}
                lang={LANG_LABEL[p.lang]}
                topic={label(p.topics[0] ?? '')}
                interview={p.interview}
                solved={Boolean(progress[p.id]?.passed)}
                to={`/arena/${p.id}`}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
