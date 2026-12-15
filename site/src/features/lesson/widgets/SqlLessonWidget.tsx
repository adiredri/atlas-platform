import { lazy, Suspense } from 'react';
import { SkeletonBlock } from '@/ui';
import { sqlWidget } from '@/features/arena/widgets';

const SqlPlayground = lazy(() => import('@/features/arena/SqlPlayground').then((m) => ({ default: m.SqlPlayground })));

/** The first SQL code block of the lesson's "play" section is the starter query of the widget. */
export function starterFromHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const code = doc.querySelector('pre code.language-sql') ?? doc.querySelector('pre code');
  return (code?.textContent ?? '').trim();
}

/** Mounts the SQL playground for lessons whose front matter says `widget: sql-<dataset>` (ids in features/arena/widgets.ts). */
export function SqlLessonWidget({ widgetId, playHtml }: { widgetId: string; playHtml: string }) {
  const w = sqlWidget(widgetId);
  if (!w) return null;
  return (
    <Suspense fallback={<SkeletonBlock lines={4} />}>
      <SqlPlayground dataset={w.dataset} engine={w.engine} starter={starterFromHtml(playHtml) || 'SELECT 1;'} />
    </Suspense>
  );
}
