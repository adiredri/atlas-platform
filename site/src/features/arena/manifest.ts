import { lazy } from 'react';
import type { FeatureManifest } from '@/app/features';
import type { SearchResult } from '@/ui';
import { rank } from '@/ui';
import { loadArenaProblems, peekArenaProblems } from './content';

const problemSearch = {
  id: 'arena-problems',
  group: 'זירה',
  order: 30,
  search(query: string): SearchResult[] {
    if (!query.trim()) return [];
    // never make the palette wait for the network: use what is loaded, and start loading for the next keystroke
    const problems = peekArenaProblems();
    if (!problems) {
      void loadArenaProblems().catch(() => undefined);
      return [];
    }
    const items = problems.map((p) => ({
      id: `problem-${p.id}`,
      title: `${p.number}. ${p.title}`,
      subtitle: p.lang === 'python' ? 'שאלת Python' : 'שאלת SQL',
      to: `/arena/${p.id}`,
      keywords: [p.id, ...p.topics],
    }));
    return rank(items, query, (i) => [i.title, i.id, ...(i.keywords ?? [])]);
  },
};

const manifest: FeatureManifest = {
  id: 'arena',
  routes: [
    { path: '/arena', area: 'arena', title: 'זירה', component: lazy(() => import('./ArenaPage')) },
    {
      path: '/arena/:id',
      area: 'arena',
      title: (p) => `שאלה ${p.id ?? ''}`,
      crumbs: (p) => [{ label: 'זירה', to: '/arena' }, { label: p.id ?? '' }],
      component: lazy(() => import('./ProblemPage')),
    },
  ],
  search: [problemSearch],
};
export default manifest;
