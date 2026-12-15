import { lazy } from 'react';
import type { FeatureManifest } from '@/app/features';
import type { SearchResult } from '@/ui';
import { rank } from '@/ui';

const problemSearch = {
  id: 'arena-problems',
  group: 'זירה',
  order: 30,
  async search(query: string): Promise<SearchResult[]> {
    if (!query.trim()) return [];
    const { loadSqlProblems } = await import('./content');
    let problems;
    try {
      problems = await loadSqlProblems();
    } catch {
      return [];
    }
    const items = problems.map((p) => ({
      id: `problem-${p.id}`,
      title: `${p.number}. ${p.title}`,
      subtitle: 'שאלת SQL',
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
