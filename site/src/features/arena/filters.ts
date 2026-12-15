import type { ArenaLang, ArenaProblem, Difficulty } from './problem';
import type { ProgressMap } from './progress';

export interface Filters {
  /** which language's problems the list shows */
  lang: ArenaLang;
  difficulty: Difficulty | 'all';
  topic: string | 'all';
  interview: boolean;
  status: 'all' | 'open' | 'done';
  q: string;
  /** an academy module id (SQL m20..m25, Python m30..m35): only problems that belong to one of its lessons */
  module: string | 'all';
}

export const DEFAULT_FILTERS: Filters = { lang: 'sql', difficulty: 'all', topic: 'all', interview: false, status: 'all', q: '', module: 'all' };

export function filtersFromParams(p: URLSearchParams): Filters {
  const d = p.get('d');
  const s = p.get('s');
  return {
    lang: p.get('l') === 'py' ? 'python' : 'sql',
    difficulty: d === 'easy' || d === 'medium' || d === 'hard' ? d : 'all',
    topic: p.get('t') ?? 'all',
    interview: p.get('i') === '1',
    status: s === 'open' || s === 'done' ? s : 'all',
    q: p.get('q') ?? '',
    module: /^m\d{2}$/.test(p.get('m') ?? '') ? (p.get('m') as string) : 'all',
  };
}

export function filtersToParams(f: Filters): URLSearchParams {
  const p = new URLSearchParams();
  if (f.lang === 'python') p.set('l', 'py');
  if (f.difficulty !== 'all') p.set('d', f.difficulty);
  if (f.topic !== 'all') p.set('t', f.topic);
  if (f.interview) p.set('i', '1');
  if (f.status !== 'all') p.set('s', f.status);
  if (f.q.trim()) p.set('q', f.q.trim());
  if (f.module !== 'all') p.set('m', f.module);
  return p;
}

export function applyFilters(problems: ArenaProblem[], f: Filters, progress: ProgressMap, names: Record<string, string>): ArenaProblem[] {
  const q = f.q.trim().toLowerCase();
  return problems.filter((p) => {
    if (p.lang !== f.lang) return false;
    if (f.difficulty !== 'all' && p.difficulty !== f.difficulty) return false;
    if (f.topic !== 'all' && !p.topics.includes(f.topic)) return false;
    if (f.interview && !p.interview) return false;
    if (f.module !== 'all' && !p.lessons.some((l) => l.startsWith(`${f.module}-`))) return false;
    const solved = Boolean(progress[p.id]?.passed);
    if (f.status === 'open' && solved) return false;
    if (f.status === 'done' && !solved) return false;
    if (q) {
      const hay = [p.title, p.id, String(p.number), ...p.topics, ...p.topics.map((t) => names[t] ?? '')].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/** Topics ordered by how many problems use them. */
export function topicCounts(problems: ArenaProblem[]): Array<[string, number]> {
  const m = new Map<string, number>();
  for (const p of problems) for (const t of p.topics) m.set(t, (m.get(t) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
