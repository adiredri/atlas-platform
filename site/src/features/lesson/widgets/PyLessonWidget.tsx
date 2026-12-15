import { lazy, Suspense } from 'react';
import { SkeletonBlock } from '@/ui';
import { pyWidget } from '@/features/arena/widgets';

const PyPlayground = lazy(() => import('@/features/arena/PyPlayground').then((m) => ({ default: m.PyPlayground })));

/** The first Python code block of the lesson's "play" section is the starter code of the widget. */
export function starterFromHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const code = doc.querySelector('pre code.language-python') ?? doc.querySelector('pre code.language-py') ?? doc.querySelector('pre code');
  return (code?.textContent ?? '').trim();
}

/** Mounts the Python playground for lessons whose front matter says `widget: py-play` or `py-pandas`. */
export function PyLessonWidget({ widgetId, playHtml }: { widgetId: string; playHtml: string }) {
  const w = pyWidget(widgetId);
  if (!w) return null;
  return (
    <Suspense fallback={<SkeletonBlock lines={4} />}>
      <PyPlayground starter={starterFromHtml(playHtml) || 'print("שלום")'} prefetchPandas={w.pandas} />
    </Suspense>
  );
}
