import { lazy } from 'react';
import type { FeatureManifest } from '@/app/features';
import { normalize } from '@/ui';
import { content } from './content';

/**
 * The learning path and the lesson renderer.
 *  /path            the module map, role tracks and the next lesson
 *  /path/:module    the same page with one module selected
 *  /lesson/:id      a lesson (the fixed 10-part anatomy)
 */
const manifest: FeatureManifest = {
  id: 'lesson',
  routes: [
    { path: '/path', area: 'path', title: 'מסלול', component: lazy(() => import('./PathPage')) },
    {
      path: '/path/:module',
      area: 'path',
      title: 'מסלול',
      crumbs: () => [{ label: 'מסלול', to: '/path' }, { label: 'מודול' }],
      component: lazy(() => import('./PathPage')),
    },
    {
      path: '/lesson/:id',
      area: 'path',
      title: (p) => `שיעור ${p.id ?? ''}`,
      component: lazy(() => import('./LessonPage')),
    },
  ],
  search: [
    {
      id: 'lessons',
      group: 'שיעורים',
      order: 10,
      async search(query) {
        try {
          const all = await content.search();
          const q = normalize(query);
          return all
            .filter((r) => r.k === 'lesson' && (!q || r.n.includes(q)))
            .slice(0, 8)
            .map((r) => ({ id: r.id, title: r.t, subtitle: r.e, to: `/lesson/${r.id}`, keywords: [r.e] }));
        } catch {
          return [];
        }
      },
    },
  ],
};
export default manifest;
