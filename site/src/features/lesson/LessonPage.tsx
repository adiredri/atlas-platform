import { Suspense, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, BookX, Check, Undo2 } from 'lucide-react';
import { AppLink, Breadcrumbs, Button, Chip, EmptyState, IsoNode, Ltr, ProgressBar, SegmentedControl, SkeletonBlock, Stepper } from '@/ui';
import { ArchitectQuestion } from './Architect';
import { BugHunt } from './BugHunt';
import { content } from './content';
import { useAsync } from './hooks';
import { lessonSequence, mergeModules, neighbours } from './order';
import { BeforeYouStart, CodeRefs, ConceptSection, ExerciseCard, RoleLens, SectionShell } from './Parts';
import { Prose } from './Prose';
import { Quiz } from './Quiz';
import { percentOf, progress, useProgress } from './progress';
import { WIDGETS } from './widgets';
import { NoteTools } from '@/features/progress/NoteTools';
import { LessonDiscussion } from '@/features/social/ProblemSocial';
import { SqlLessonWidget } from './widgets/SqlLessonWidget';
import { PyLessonWidget } from './widgets/PyLessonWidget';
import type { Lesson } from './types';

/** Which of the 10 sections is under the reading line. The learner's progress is the furthest section reached. */
function useActiveSection(ready: boolean, lessonId: string) {
  const [active, setActive] = useState(1);
  useEffect(() => {
    if (!ready) return;
    const els = Array.from(document.querySelectorAll<HTMLElement>('[data-section]'));
    if (!('IntersectionObserver' in window) || els.length === 0) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            const n = Number((e.target as HTMLElement).dataset.section);
            setActive(n);
            progress.reach(lessonId, n);
          }
        }
      },
      { rootMargin: '-25% 0% -65% 0%' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [ready, lessonId]);
  return active;
}

function LessonBody({ lesson }: { lesson: Lesson }) {
  const p = useProgress();
  const beginner = p.beginner;
  const st = p.lessons[lesson.id];
  const active = useActiveSection(true, lesson.id);
  const mods = useAsync(() => content.modules(), 'modules');
  const seq = useMemo(() => (mods.status === 'ready' ? lessonSequence(mergeModules(mods.data)) : []), [mods]);
  const { prev, next } = neighbours(seq, lesson.id);
  const mod = mods.status === 'ready' ? mergeModules(mods.data).find((m) => m.id === lesson.module) : undefined;
  const Widget = lesson.widget ? WIDGETS[lesson.widget] : undefined;
  const labels = lesson.sections.map((s) => s.heading);

  useEffect(() => {
    document.title = `${lesson.title_he} · אטלס הדאטה`;
  }, [lesson.title_he]);

  const body = (s: Lesson['sections'][number]) => {
    switch (s.id) {
      case 'concept':
        return <ConceptSection lessonId={lesson.id} title={lesson.title_he} html={s.html} beginner={beginner} />;
      case 'code':
        return (
          <>
            <Prose html={s.html} />
            <CodeRefs refs={lesson.code_refs} />
          </>
        );
      case 'play':
        return (
          <>
            {Widget && (
              <Suspense fallback={<SkeletonBlock lines={4} />}>
                <Widget />
              </Suspense>
            )}
            {!Widget && lesson.widget?.startsWith('sql-') && <SqlLessonWidget widgetId={lesson.widget} playHtml={s.html} />}
            {!Widget && lesson.widget?.startsWith('py-') && <PyLessonWidget widgetId={lesson.widget} playHtml={s.html} />}
            <Prose html={s.html} />
          </>
        );
      case 'quiz':
        return (
          <>
            <Prose html={s.html} />
            <Quiz lessonId={lesson.id} questions={lesson.quiz} />
          </>
        );
      case 'bug':
        return (
          <>
            <Prose html={s.html} />
            <BugHunt lesson={lesson} />
          </>
        );
      case 'architect':
        return (
          <>
            <Prose html={s.html} />
            <ArchitectQuestion lesson={lesson} />
          </>
        );
      case 'exercise':
        return (
          <>
            <Prose html={s.html} />
            <ExerciseCard lesson={lesson} />
            <RoleLens roles={lesson.roles} />
          </>
        );
      default:
        return <Prose html={s.html} />;
    }
  };

  return (
    <article className="mx-auto grid min-w-0 max-w-prose grid-cols-[minmax(0,1fr)] gap-6">
      <header className="grid gap-3">
        <Breadcrumbs
          items={[
            { label: 'מסלול', to: '/path' },
            { label: mod?.title_he ?? lesson.module, to: `/path/${lesson.module}` },
            { label: lesson.title_he },
          ]}
        />
        <h1 className="text-2xl font-extrabold tracking-tight [text-wrap:balance] lg:text-3xl">
          <IsoNode>{lesson.title_he}</IsoNode>
        </h1>
        <p className="text-base text-t2" dir="ltr" lang="en">
          {lesson.title_en}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone="level">רמה {lesson.level}</Chip>
          <Chip>{lesson.minutes} דק׳</Chip>
          {lesson.status === 'draft' && <Chip tone="warn">טיוטה</Chip>}
          {st?.completed && (
            <Chip tone="ok" dot>
              הושלם
            </Chip>
          )}
          <span className="ms-auto">
            <SegmentedControl
              label="רמת הסבר"
              value={beginner ? 'beginner' : 'normal'}
              onValueChange={(v) => progress.setBeginner(v === 'beginner')}
              items={[
                { value: 'normal', label: 'רגיל' },
                { value: 'beginner', label: 'מצב מתחילים' },
              ]}
            />
          </span>
        </div>
        <ProgressBar value={percentOf(st)} label={`התקדמות בשיעור: ${percentOf(st)}%`} />
      </header>

      <div className="sticky top-topbar z-10 bg-bg/90 py-2 backdrop-blur-glass">
        <Stepper current={active} labels={labels} />
        <p className="mt-1 text-xs text-t2" aria-hidden="true">
          חלק {active} מתוך 10: <IsoNode>{labels[active - 1] ?? ''}</IsoNode>
        </p>
      </div>

      <BeforeYouStart ids={lesson.prereq_terms} beginner={beginner} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-9">
        {lesson.sections.map((s, i) => (
          <SectionShell key={s.id} id={s.id} n={i + 1} title={s.heading}>
            {body(s)}
          </SectionShell>
        ))}
      </div>

      <footer className="grid gap-4 border-t border-bd pt-5">
        <div className="flex flex-wrap items-center gap-3">
          {st?.completed ? (
            <Button variant="secondary" icon={<Undo2 className="size-4" aria-hidden="true" />} onClick={() => progress.uncomplete(lesson.id)}>
              בטל סימון כהושלם
            </Button>
          ) : (
            <Button variant="brand" icon={<Check className="size-4" aria-hidden="true" />} onClick={() => progress.complete(lesson.id)}>
              סיימתי את השיעור
            </Button>
          )}
          <span className="text-sm text-t2">
            נבדק מול מקורות חיצוניים: <Ltr>{lesson.verified}</Ltr>
          </span>
        </div>
        <NoteTools kind="lesson" refId={lesson.id} />
        <LessonDiscussion lessonId={lesson.id} />
        <nav aria-label="ניווט בין שיעורים" className="grid gap-3 sm:grid-cols-2">
          {prev ? (
            <AppLink to={`/lesson/${prev.id}`} className="flex items-center gap-2 rounded-lg border border-bd bg-s1 p-3.5 no-underline">
              <ArrowRight className="size-5 shrink-0" aria-hidden="true" />
              <span>
                <span className="block text-xs text-t2">השיעור הקודם</span>
                <b className="text-base text-t1"><IsoNode>{prev.title_he}</IsoNode></b>
              </span>
            </AppLink>
          ) : (
            <span />
          )}
          {next && (
            <AppLink to={`/lesson/${next.id}`} className="flex items-center justify-end gap-2 rounded-lg border border-bd bg-s1 p-3.5 text-end no-underline">
              <span>
                <span className="block text-xs text-t2">השיעור הבא במסלול</span>
                <b className="text-base text-t1"><IsoNode>{next.title_he}</IsoNode></b>
              </span>
              <ArrowLeft className="size-5 shrink-0" aria-hidden="true" />
            </AppLink>
          )}
        </nav>
      </footer>
    </article>
  );
}

export default function LessonPage({ params }: { params: { id?: string } }) {
  const id = params.id ?? '';
  const res = useAsync(() => content.lesson(id), id);
  if (res.status === 'loading') return <SkeletonBlock lines={8} />;
  if (res.status === 'error')
    return <EmptyState icon={<BookX />} title="לא הצלחנו לטעון את השיעור" hint="בדקו את החיבור ונסו שוב." action={<Button onClick={() => location.reload()}>נסה שוב</Button>} />;
  if (!res.data)
    return (
      <EmptyState
        icon={<BookX />}
        title="השיעור הזה עדיין לא נכתב"
        hint="המסלול כולל אותו, אבל התוכן בדרך."
        action={
          <AppLink to="/path">
            <Button tabIndex={-1}>חזרה למסלול</Button>
          </AppLink>
        }
      />
    );
  return <LessonBody key={res.data.id} lesson={res.data} />;
}
