import type { ReactNode } from 'react';

/** One thing the command palette can open. `to` is a site path (`/term/orchestration`), never an external URL. */
export interface SearchResult {
  id: string;
  title: string;
  subtitle?: string;
  to: string;
  /** extra words to match, e.g. English names or Hebrew spellings */
  keywords?: string[];
  icon?: ReactNode;
}

/**
 * Features register a provider in their manifest. The palette calls every provider and shows
 * the results in groups ordered by `order`. An empty query asks for suggestions.
 */
export interface SearchProvider {
  id: string;
  /** the group heading in Hebrew, e.g. "מונחים" */
  group: string;
  order?: number;
  search: (query: string) => SearchResult[] | Promise<SearchResult[]>;
}

const NIQQUD = /[֑-ׇ]/g;

/** Lower-cases, drops Hebrew points, collapses punctuation and whitespace. */
export function normalize(s: string): string {
  return s.normalize('NFKD').replace(NIQQUD, '').toLowerCase().replace(/[\s\-_/.,:;()'"׳״]+/g, ' ').trim();
}

/**
 * Scores how well `query` matches the fields. Every word of the query must appear somewhere (0 = no match).
 * Higher is better: whole-field match, then starts-with, then word-start, then substring.
 */
export function matchScore(query: string, ...fields: Array<string | undefined>): number {
  const q = normalize(query);
  if (!q) return 1;
  const words = q.split(' ');
  const hay = fields.filter((f): f is string => Boolean(f)).map(normalize);
  let total = 0;
  for (const w of words) {
    let best = 0;
    for (const f of hay) {
      if (f === w) best = Math.max(best, 100);
      else if (f.startsWith(w)) best = Math.max(best, 70);
      else if (f.includes(` ${w}`)) best = Math.max(best, 50);
      else if (f.includes(w)) best = Math.max(best, 25);
    }
    if (best === 0) return 0;
    total += best;
  }
  return total / words.length;
}

/** Filters and ranks a list by `matchScore`. Stable for equal scores. */
export function rank<T>(items: T[], query: string, fields: (item: T) => Array<string | undefined>, limit = 8): T[] {
  return items
    .map((item, i) => ({ item, i, s: matchScore(query, ...fields(item)) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.item);
}
