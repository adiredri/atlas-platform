import { useMemo } from 'react';
import { ArrowLeft, Play } from 'lucide-react';
import { AppLink, Button, IsoNode, ProgressRing, SkeletonBlock } from '@/ui';
import { content } from '@/features/lesson/content';
import { useAsync } from '@/features/lesson/hooks';
import { lessonSequence, mergeModules, orderForTrack, type PathModule } from '@/features/lesson/order';
import { percentOf, useProgress, type ProgressState } from '@/features/lesson/progress';
import { usePointer } from './lib/resume';

export interface ContinueTarget {
  lessonId: string;
  title: string;
  moduleTitle: string;
  /** "resume" a lesson that was started and not finished, "next" the next one on the path, "start" for a new learner */
  kind: 'resume' | 'next' | 'start';
  /** 0..100 */
  percent: number;
  /** section reached, 1..10 */
  reached: number;
}

interface SeqEntry {
  id: string;
  title_he: string;
  module: string;
}

/**
 * Decides where "continue where I left off" goes. The lesson touched last wins if it is not finished; otherwise the next
 * lesson of the learner's role track that is not completed. Pure, so the rules are tested without a screen.
 */
export function pickContinue(
  pointerLesson: string | null,
  state: ProgressState,
  seq: SeqEntry[],
  nextId: string | null,
  moduleTitle: (id: string) => string,
): ContinueTarget | null {
  const byId = new Map(seq.map((l) => [l.id, l]));
  const make = (id: string, kind: ContinueTarget['kind']): ContinueTarget | null => {
    const l = byId.get(id);
    if (!l) return null;
    const s = state.lessons[id];
    return { lessonId: id, title: l.title_he, moduleTitle: moduleTitle(l.module), kind, percent: percentOf(s), reached: s?.reached ?? 0 };
  };
  if (pointerLesson && byId.has(pointerLesson) && !state.lessons[pointerLesson]?.completed) {
    const t = make(pointerLesson, 'resume');
    if (t) return t;
  }
  if (nextId) {
    const started = (state.lessons[nextId]?.reached ?? 0) > 0;
    const anyDone = Object.values(state.lessons).some((l) => l.completed);
    return make(nextId, started ? 'resume' : anyDone ? 'next' : 'start');
  }
  return null;
}

/** The first lesson not completed, walking the modules in the track's order (same rule as the path page). */
function firstOpen(ordered: PathModule[], state: ProgressState): string | null {
  for (const m of ordered) for (const l of m.lessons) if (!state.lessons[l.id]?.completed) return l.id;
  return null;
}

export function useContinue() {
  const res = useAsync(() => content.modules(), 'modules');
  const state = useProgress();
  const pointer = usePointer();
  const track = state.track ?? 'bi_de';
  return useMemo(() => {
    if (res.status !== 'ready') return { status: res.status, target: null as ContinueTarget | null };
    const modules = mergeModules(res.data);
    const ordered = orderForTrack(modules, track).filter((m) => m.built);
    const titles = new Map(modules.map((m) => [m.id, m.title_he]));
    const target = pickContinue(pointer.lesson, state, lessonSequence(modules), firstOpen(ordered, state), (id) => titles.get(id) ?? '');
    return { status: 'ready' as const, target };
  }, [res, state, pointer.lesson, track]);
}

const LABEL = { resume: 'המשך מאיפה שעצרת', next: 'השיעור הבא שלך', start: 'מתחילים כאן' } as const;
const BUTTON = { resume: 'המשך שיעור', next: 'התחל שיעור', start: 'התחל שיעור' } as const;

/** The first-class "continue where I left off" card. The same card sits on the home page and on the progress page. */
export function ContinueCard({ className }: { className?: string }) {
  const { status, target } = useContinue();
  const pointer = usePointer();
  if (status === 'loading') return <SkeletonBlock lines={3} />;
  if (!target) {
    return (
      <div className={className}>
        <div className="rounded-xl border border-bd bg-s1 p-4 text-md text-t2">
          <IsoNode>עוד אין שיעור להמשיך. פתחו את המסלול ובחרו שיעור ראשון.</IsoNode>{' '}
          <AppLink to="/path" className="font-semibold text-pri-ink">
            למסלול
          </AppLink>
        </div>
      </div>
    );
  }
  return (
    <div className={className}>
      <div className="grid items-center gap-4 rounded-xl border border-bd bg-s1 p-4 sm:grid-cols-[auto_minmax(0,1fr)] lg:p-5">
        <ProgressRing value={target.percent} label={`התקדמות בשיעור: ${target.percent}%`} />
        <div className="grid min-w-0 gap-2">
          <span className="text-sm text-t2">
            {LABEL[target.kind]}
            {target.moduleTitle && (
              <>
                {' · '}
                <IsoNode>{target.moduleTitle}</IsoNode>
              </>
            )}
          </span>
          <h2 className="text-lg font-semibold">
            <IsoNode>{target.title}</IsoNode>
          </h2>
          {target.kind === 'resume' && target.reached > 0 && <span className="text-sm text-t2">עצרת בחלק {Math.min(target.reached, 10)} מתוך 10</span>}
          <div className="flex flex-wrap gap-2">
            <AppLink to={`/lesson/${target.lessonId}`} className="no-underline">
              <Button tabIndex={-1} icon={<ArrowLeft className="size-4" aria-hidden="true" />}>
                {BUTTON[target.kind]}
              </Button>
            </AppLink>
            {pointer.problem && (
              <AppLink to={`/arena/${pointer.problem}`} className="no-underline">
                <Button variant="secondary" tabIndex={-1} icon={<Play className="size-4" aria-hidden="true" />}>
                  הבעיה האחרונה
                </Button>
              </AppLink>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
