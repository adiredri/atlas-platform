import { useState } from 'react';
import { ArrowLeft, Database, FileCode2, TriangleAlert } from 'lucide-react';
import { AppLink, Button, Chip, EmptyState, IsoNode, ProgressBar, SkeletonBlock } from '@/ui';
import { loadModules, loadSqlProblems, type ModuleDoc } from '../arena/content';
import { useAsync } from '../arena/useAsync';
import { useProgress } from '../arena/progress';
import type { ArenaProblem } from '../arena/problem';

/** The six SQL levels are modules m20 to m25 of the content. */
export const SQL_MODULE = /^m2[0-5]$/;

/** What differs between the academies that share this page (SQL, Python). */
export interface AcademyConfig {
  id: string;
  title: string;
  intro: string;
  /** which modules belong to the academy */
  modules: RegExp;
  loadProblems: () => Promise<ArenaProblem[]>;
  /** the arena's language switch value for the "all problems" link */
  arenaQuery: string;
  /** what a module is called: רמה (level) or חלק (part) */
  unit: string;
  icon: 'database' | 'code';
}

export const SQL_ACADEMY: AcademyConfig = {
  id: 'sql',
  title: 'אקדמיית SQL',
  intro: 'מ-SELECT ראשון ועד רמת Data Engineer, בשש רמות. כל שיעור מסביר רעיון אחד על הטבלאות של פרויקט העמלות, ונותן תרגילים שנבדקים אוטומטית.',
  modules: SQL_MODULE,
  loadProblems: loadSqlProblems,
  arenaQuery: '',
  unit: 'רמה',
  icon: 'database',
};

async function loadAcademy(cfg: AcademyConfig): Promise<{ modules: ModuleDoc[]; problems: ArenaProblem[] }> {
  const [modules, problems] = await Promise.all([loadModules(), cfg.loadProblems().catch(() => [] as ArenaProblem[])]);
  return { modules: modules.filter((m) => cfg.modules.test(m.id)).sort((a, b) => a.order - b.order), problems };
}

export default function SqlAcademyPage() {
  return <Academy config={SQL_ACADEMY} />;
}

/** The academy page: modules as levels, their lessons, exercise counters and a link into the arena. */
export function Academy({ config }: { config: AcademyConfig }) {
  const [tick, setTick] = useState(0);
  const data = useAsync(`academy:${config.id}:${tick}`, () => loadAcademy(config));
  const progress = useProgress();

  if (data.status === 'loading') return <SkeletonBlock lines={6} className="py-6" onRetry={() => setTick((n) => n + 1)} />;
  if (data.status === 'failed')
    return <EmptyState icon={<TriangleAlert />} title="לא הצלחנו לטעון את האקדמיה" hint="בדקו את החיבור ונסו שוב." action={<Button onClick={() => setTick((n) => n + 1)}>נסה שוב</Button>} />;
  const { modules, problems } = data.value;
  if (modules.length === 0) return <EmptyState icon={config.icon === 'code' ? <FileCode2 /> : <Database />} title="האקדמיה עוד בבנייה" hint="השיעורים הראשונים בדרך." />;

  const totalSolved = problems.filter((p) => progress[p.id]?.passed).length;

  return (
    <div className="grid gap-5 pb-6">
      <header className="grid gap-2">
        <h1 className="text-2xl font-semibold lg:text-3xl">{config.title}</h1>
        <p className="max-w-prose text-t2">{config.intro}</p>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="font-semibold">
            נפתרו {totalSolved} מתוך {problems.length} תרגילים
          </span>
          <AppLink to={`/arena${config.arenaQuery}`} className="inline-flex items-center gap-1 font-semibold">
            לכל הזירה
            <ArrowLeft className="size-4" aria-hidden="true" />
          </AppLink>
        </div>
      </header>

      <ol className="m-0 grid list-none gap-4 p-0">
        {modules.map((m, i) => {
          const mine = problems.filter((p) => p.lessons.some((l) => l.startsWith(`${m.id}-`)));
          const done = mine.filter((p) => progress[p.id]?.passed).length;
          return (
            <li key={m.id}>
              <section aria-labelledby={`lvl-${m.id}`} className="grid gap-3 rounded-lg border border-bd bg-s1 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Chip tone="level">
                    {config.unit} {i + 1}
                  </Chip>
                  <Chip>{m.lesson_index.length} שיעורים</Chip>
                  {mine.length > 0 && <Chip>{mine.length} תרגילים</Chip>}
                </div>
                <h2 id={`lvl-${m.id}`} className="text-xl font-semibold">
                  <IsoNode>{m.title_he}</IsoNode>
                </h2>
                <p className="text-sm text-t2">
                  <IsoNode>{m.summary}</IsoNode>
                </p>
                {mine.length > 0 && (
                  <div className="flex items-center gap-3 text-sm">
                    <ProgressBar value={Math.round((done / mine.length) * 100)} label={`התקדמות ב${config.unit} ${i + 1}`} className="max-w-60 flex-1" />
                    <span className="text-t2">
                      {done} מתוך {mine.length}
                    </span>
                  </div>
                )}
                <ol className="m-0 grid list-none gap-1 p-0">
                  {m.lesson_index.map((l) => {
                    const exercises = problems.filter((p) => p.lessons.includes(l.id));
                    const solved = exercises.filter((p) => progress[p.id]?.passed).length;
                    return (
                      <li key={l.id}>
                        <AppLink
                          to={`/lesson/${l.id}`}
                          className="flex min-h-touch items-center justify-between gap-3 rounded-md px-2 py-1.5 text-t1 no-underline hover:bg-s2 lg:min-h-ctl"
                        >
                          <span className="min-w-0">
                            <span className="me-2 text-t2">{l.order}.</span>
                            <IsoNode>{l.title_he}</IsoNode>
                          </span>
                          <span className="shrink-0 text-xs text-t2">
                            {l.minutes} דק׳{exercises.length > 0 ? ` · ${solved}/${exercises.length} תרגילים` : ''}
                          </span>
                        </AppLink>
                      </li>
                    );
                  })}
                </ol>
                {mine.length > 0 && (
                  <div>
                    <AppLink to={`/arena?${config.arenaQuery ? `${config.arenaQuery.slice(1)}&` : ''}m=${m.id}`} className="no-underline">
                      <Button variant="secondary" size="sm" tabIndex={-1}>
                        תרגלו את ה{config.unit} {i + 1} בזירה
                      </Button>
                    </AppLink>
                  </div>
                )}
              </section>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
