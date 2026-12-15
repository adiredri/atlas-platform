import { useMemo } from 'react';
import { loadIndex } from '@/features/progress/lib/content';
import { loadArenaProblems } from '@/features/arena/content';
import type { ProblemLite } from './lib/weekly';
import { useQuery } from './hooks';

/** Hebrew titles for lesson ids and module ids, so feed lines and cards read as sentences. Empty until the content loads. */
export function useModuleNames(): Map<string, string> {
  const q = useQuery('names:lessons', async () => {
    const idx = await loadIndex();
    const m = new Map<string, string>();
    for (const l of idx.lessons) m.set(l.id, l.title_he);
    return m;
  });
  return useMemo(() => (q.status === 'ready' ? q.value : new Map<string, string>()), [q]);
}

export interface ProblemInfo extends ProblemLite {
  title: string;
  number: number;
}
/** The arena's problems with the fields the social pages need, loaded once. */
export function useProblems(): { problems: ProblemInfo[]; ready: boolean } {
  const q = useQuery('names:problems', async () => (await loadArenaProblems()).map((p) => ({ id: p.id, lang: p.lang, difficulty: p.difficulty, topics: p.topics, title: p.title, number: p.number }) as ProblemInfo));
  return useMemo(() => ({ problems: q.status === 'ready' ? q.value : [], ready: q.status !== 'loading' }), [q]);
}
