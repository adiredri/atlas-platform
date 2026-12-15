import { useEffect, useState } from 'react';
import { FileWarning } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { Callout, EmptyState, Skeleton, StatTile } from '@/ui';
import { content, type ContentManifest, type Lesson } from '@/content/client';
import { LessonHtml } from '@/content/LessonHtml';

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; manifest: ContentManifest; lesson?: Lesson; wanted: string };

const AREA_LABEL: Record<string, string> = {
  modules: 'מודולים',
  path: 'שיעורים',
  glossary: 'מונחים',
  library: 'כלים',
  problems: 'בעיות',
  datasets: 'דאטהסטים',
  hub: 'טבלאות',
  search: 'רשומות חיפוש',
};

export default function ContentLab() {
  const [params] = useSearchParams();
  const wanted = params.get('lesson') ?? 'm05-l3';
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const manifest = await content.manifest();
        const lesson = await content.item<Lesson>('path', wanted);
        if (live) setState({ status: 'ready', manifest, lesson, wanted });
      } catch (e) {
        if (live) setState({ status: 'error', message: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      live = false;
    };
  }, [wanted]);

  if (state.status === 'loading') return <div data-testid="content-loading"><Skeleton className="h-40" /></div>;
  if (state.status === 'error')
    return (
      <EmptyState
        icon={<FileWarning />}
        title="התוכן לא נטען"
        hint={`manifest.json לא נמצא או לא תקין (${state.message}). מריצים npm run build או node scripts/prepare.mjs.`}
      />
    );

  const { manifest, lesson } = state;
  return (
    <div className="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-6" data-testid="content-lab">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-extrabold">חוזה התוכן</h1>
        <p className="text-t2">
          עמוד הוכחה: הדפדפן קורא את manifest.json, מוצא באיזה קובץ יושב השיעור, וטוען רק אותו. גרסת תוכן{' '}
          <bdi dir="ltr" className="font-mono">{manifest.commit.slice(0, 7)}</bdi>.
        </p>
      </header>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Object.entries(manifest.areas).map(([area, a]) => (
          <StatTile key={area} label={AREA_LABEL[area] ?? area} value={String(a.count)} />
        ))}
      </div>

      {!lesson ? (
        <Callout kind="tip" title="אין עדיין שיעור כזה">
          השיעור <bdi dir="ltr" className="font-mono">{state.wanted}</bdi> לא קיים בבנייה הנוכחית. כדי לראות את שיעור הדוגמה:{' '}
          <bdi dir="ltr" className="font-mono">python -m tools.course_ci build --root course/examples --out public/content</bdi>.
        </Callout>
      ) : (
        <article className="flex min-w-0 flex-col gap-5" data-testid="lesson">
          <div>
            <h2 className="text-xl font-extrabold" data-testid="lesson-title">{lesson.title_he}</h2>
            <p className="text-sm text-t2">
              <bdi dir="ltr">{lesson.title_en}</bdi> · רמה {lesson.level} · {lesson.minutes} דק׳
            </p>
          </div>
          {lesson.sections.map((s, i) => (
            <section key={i} className="flex min-w-0 flex-col gap-2">
              <h3 className="text-lg font-semibold">{s.heading}</h3>
              <LessonHtml html={s.html} className="flex min-w-0 flex-col gap-3 leading-relaxed [&_a]:text-pri-ink [&_a]:underline [&_pre]:overflow-x-auto" />
            </section>
          ))}
          {lesson.code_refs.length > 0 && (
            <section className="flex flex-col gap-2">
              <h3 className="text-lg font-semibold">קוד אמיתי בפרויקט</h3>
              <ul className="flex flex-col gap-1 text-sm">
                {lesson.code_refs.map((r) => (
                  <li key={`${r.path}#${r.symbol}`}>
                    <a className="break-all text-pri-ink underline" dir="ltr" href={r.url} target="_blank" rel="noopener noreferrer">
                      {r.path}:{r.line}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </article>
      )}
    </div>
  );
}
