import { useMemo } from 'react';
import { ArrowLeft, Clock, Map as MapIcon } from 'lucide-react';
import { AppLink, Button, Chip, EmptyState, IsoNode, LessonCard, ProgressBar, SkeletonBlock, cn, type Domain } from '@/ui';
import { COVERAGE_HE, ROLE_TRACKS, STAGES, WEIGHT_HE, moduleTick } from './curriculum';
import { content } from './content';
import { useAsync } from './hooks';
import { lessonSequence, mergeModules, orderForTrack, weightFor, type PathModule } from './order';
import { percentOf, progress, statusOf, useProgress, type ProgressState } from './progress';
import type { ModuleData, Stage } from './types';

const STAGE_DOMAIN: Record<Stage, Domain> = {
  entry: 'foundations',
  source: 'generation',
  ingestion: 'ingestion',
  storage: 'storage',
  processing: 'processing',
  serving: 'serving',
  career: 'cross',
};

export function moduleDone(m: PathModule, p: ProgressState): { done: number; total: number } {
  const total = m.lessons.length;
  const done = m.lessons.filter((l) => p.lessons[l.id]?.completed).length;
  return { done, total };
}

/** The first lesson the learner has not completed, walking modules in the track's order. */
export function nextLesson(ordered: PathModule[], p: ProgressState) {
  for (const m of ordered) {
    for (const l of m.lessons) if (!p.lessons[l.id]?.completed) return { module: m, lesson: l };
  }
  return null;
}

function ModuleTile({ m, selected, weight }: { m: PathModule; selected: boolean; weight: number }) {
  return (
    <AppLink
      to={`/path/${m.id}`}
      aria-current={selected ? 'true' : undefined}
      aria-label={`${moduleTick(m.id)}. ${m.title_he}${m.built ? '' : ' (בקרוב)'}. חשיבות: ${WEIGHT_HE[weight]}`}
      className={cn(
        'grid min-h-touch min-w-touch place-items-center rounded-md border px-2.5 text-sm font-semibold no-underline',
        selected ? 'border-pri bg-pri text-on-pri' : m.built ? 'border-bd bg-s1 text-t1' : 'border-bd bg-s2 text-t2',
        m.coverage === 'theory' && 'border-dashed',
      )}
      style={weight > 0 && !selected ? { boxShadow: `inset 0 calc(var(--spacing) * -1) 0 0 color-mix(in srgb, var(--pri) ${weight * 33}%, transparent)` } : undefined}
    >
      {moduleTick(m.id)}
    </AppLink>
  );
}

function ModuleMap({ modules, selected, track, built }: { modules: PathModule[]; selected: string; track: string; built: Map<string, ModuleData> }) {
  const w = (m: PathModule) => weightFor(track, m.id, built.get(m.id)?.roles);
  return (
    <section aria-label="מפת המודולים" className="grid gap-3 rounded-xl border border-bd bg-s1 p-3.5 lg:p-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {STAGES.map((st) => (
          <div key={st.id} className="grid content-start gap-1.5">
            <b className="text-sm">{st.he}</b>
            <small className="text-xs text-t2" dir="ltr">
              {st.en}
            </small>
            <div className="flex flex-wrap gap-1.5">
              {modules
                .filter((m) => m.stage === st.id && !m.cross)
                .map((m) => (
                  <ModuleTile key={m.id} m={m} selected={m.id === selected} weight={w(m)} />
                ))}
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 border-t border-bd pt-3">
        <b className="me-1 text-sm">נושאים חוצים</b>
        {modules
          .filter((m) => m.cross)
          .map((m) => (
            <ModuleTile key={m.id} m={m} selected={m.id === selected} weight={w(m)} />
          ))}
      </div>
      <p className="text-xs text-t2">הפס הכחול בתחתית הריבוע הוא החשיבות של המודול לתפקיד שבחרתם. מסגרת מקווקווה: נלמד כתיאוריה עם מעבדה.</p>
    </section>
  );
}

export default function PathPage({ params }: { params: { module?: string } }) {
  const res = useAsync(() => content.modules(), 'modules');
  const p = useProgress();
  const track = p.track ?? 'bi_de';

  const built = useMemo(() => new Map((res.status === 'ready' ? res.data : []).map((m) => [m.id, m])), [res]);
  const modules = useMemo(() => mergeModules(res.status === 'ready' ? res.data : []), [res]);
  const ordered = useMemo(() => orderForTrack(modules, track), [modules, track]);
  const next = useMemo(() => nextLesson(ordered.filter((m) => m.built), p), [ordered, p]);

  if (res.status === 'loading') return <SkeletonBlock lines={8} />;
  if (res.status === 'error') return <EmptyState icon={<MapIcon />} title="לא הצלחנו לטעון את המסלול" hint="בדקו את החיבור ונסו שוב." action={<Button onClick={() => location.reload()}>נסה שוב</Button>} />;

  const selId = params.module && modules.some((m) => m.id === params.module) ? params.module : (next?.module.id ?? ordered[0]?.id ?? 'm-1');
  const sel = modules.find((m) => m.id === selId)!;
  const seq = lessonSequence(modules);
  const totalDone = seq.filter((l) => p.lessons[l.id]?.completed).length;
  const pct = seq.length ? Math.round((totalDone / seq.length) * 100) : 0;
  const lessonMeta = new Map(seq.map((l) => [l.id, l]));
  const domain = STAGE_DOMAIN[sel.stage];

  return (
    <div className="grid gap-6">
      <header className="grid gap-3 pt-2">
        <h1 className="text-2xl font-extrabold tracking-tight lg:text-3xl">המסלול</h1>
        <p className="max-w-prose text-md text-t2">
          <IsoNode>כל המודולים של עולם הדאטה, בסדר שמתאים לתפקיד שאתם רוצים. כל שיעור הוא מושג אחד על קוד אמיתי מהפרויקט.</IsoNode>
        </p>
        <div role="radiogroup" aria-label="התפקיד שלי" className="flex flex-wrap gap-2">
          {ROLE_TRACKS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={t.id === track}
              onClick={() => progress.setTrack(t.id)}
              className={cn('min-h-touch rounded-full border px-3.5 text-sm font-semibold lg:min-h-ctl-sm', t.id === track ? 'border-pri bg-pri-s text-pri-ink' : 'border-bd bg-s1 text-t2')}
            >
              <IsoNode>{t.label}</IsoNode>
            </button>
          ))}
        </div>
      </header>

      <section className="grid items-center gap-4 rounded-xl border border-bd bg-s1 p-4 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="grid gap-2">
          <span className="text-sm text-t2">
            {totalDone} מתוך {seq.length} שיעורים הושלמו
          </span>
          <ProgressBar value={pct} label={`התקדמות במסלול: ${pct}%`} />
          {next && (
            <b className="text-md">
              השיעור הבא: <IsoNode>{next.lesson.title_he}</IsoNode>
            </b>
          )}
        </div>
        {next && (
          <AppLink to={`/lesson/${next.lesson.id}`} className="no-underline">
            <Button tabIndex={-1} icon={<ArrowLeft className="size-4" aria-hidden="true" />}>
              {p.lessons[next.lesson.id]?.reached ? 'המשך שיעור' : 'התחל שיעור'}
            </Button>
          </AppLink>
        )}
      </section>

      <ModuleMap modules={modules} selected={selId} track={track} built={built} />

      <section aria-labelledby="module-title" className="grid gap-4">
        <div className="grid gap-2">
          <h2 id="module-title" className="text-xl font-semibold">
            {sel.id === 'm-1' ? '' : `מודול ${Number(sel.id.slice(1))}: `}
            <IsoNode>{sel.title_he}</IsoNode>
          </h2>
          <p className="text-sm text-t2" dir="ltr" lang="en">
            {sel.title_en}
          </p>
          <div className="flex flex-wrap gap-2">
            <Chip domain={domain}>{COVERAGE_HE[sel.coverage]}</Chip>
            {!sel.built && <Chip tone="warn">בקרוב</Chip>}
          </div>
          <p className="max-w-prose text-md">
            <IsoNode>{sel.summary}</IsoNode>
          </p>
        </div>
        {sel.built ? (
          <ol className="m-0 grid list-none gap-3 p-0 md:grid-cols-2">
            {sel.lessons.map((l, i) => {
              const st = p.lessons[l.id];
              const meta = lessonMeta.get(l.id);
              return (
                <li key={l.id}>
                  <LessonCard
                    title={`${i + 1}. ${l.title_he}`}
                    summary={l.title_en}
                    domain={domain}
                    level={l.level}
                    minutes={l.minutes}
                    status={statusOf(st)}
                    progress={percentOf(st)}
                    to={`/lesson/${meta?.id ?? l.id}`}
                    className="h-full"
                  />
                </li>
              );
            })}
          </ol>
        ) : (
          <EmptyState icon={<Clock />} title="המודול הזה עוד בכתיבה" hint="השיעורים שלו מתווספים בהדרגה. אפשר להמשיך במודולים האחרים." />
        )}
      </section>
    </div>
  );
}
