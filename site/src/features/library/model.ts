import { normalizeSearch } from '@/content/client';
import type { Domain } from '@/ui';
import type { EntryKind, GlossaryDomain, GlossaryTerm } from './types';

/*
  Pure logic of the library page: letters, search, filters, sorting and the URL form of the filters.
  Everything here is testable without a DOM.
*/

export const KIND_LABEL: Record<EntryKind, string> = {
  term: 'מונח',
  tool: 'כלי',
  language: 'שפה',
  format: 'פורמט',
  role: 'תפקיד',
};
export const KINDS = Object.keys(KIND_LABEL) as EntryKind[];

export const TIER_LABEL: Record<1 | 2 | 3, string> = { 1: 'ליבה', 2: 'נפוץ', 3: 'מתקדם' };

export const HE_LETTERS = 'אבגדהוזחטיכלמנסעפצקרשת'.split('');
export const EN_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

const NIQQUD = /[֑-ׇ]/g;
const FINAL: Record<string, string> = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };

/** The first Hebrew letter of a title, final forms folded to the regular letter; '' when it has none (a Latin title). */
export function hebrewInitial(he: string): string {
  const s = he.replace(NIQQUD, '').trimStart();
  const c = s.charAt(0);
  const folded = FINAL[c] ?? c;
  return HE_LETTERS.includes(folded) ? folded : '';
}

/** The first Latin letter of the English name, upper case; '' when it starts with a digit or a symbol. */
export function englishInitial(en: string): string {
  const c = en.trimStart().charAt(0).toUpperCase();
  return EN_LETTERS.includes(c) ? c : '';
}

export type Script = 'he' | 'en';
export type SortKey = 'popular' | 'he' | 'en';
export type ViewMode = 'cards' | 'list';

export interface Filters {
  q: string;
  kind: EntryKind | 'all';
  domain: string | 'all';
  tier: 1 | 2 | 3 | 'all';
  /** which alphabet the letter strip filters on, and the letter ('' for none) */
  script: Script;
  letter: string;
  inProject: boolean;
  sort: SortKey;
  view: ViewMode;
}

export const DEFAULT_FILTERS: Filters = { q: '', kind: 'all', domain: 'all', tier: 'all', script: 'he', letter: '', inProject: false, sort: 'popular', view: 'cards' };

export function filtersFromParams(p: URLSearchParams): Filters {
  const kind = p.get('k');
  const tier = p.get('t');
  const script: Script = p.get('s') === 'en' ? 'en' : 'he';
  const letter = p.get('l') ?? '';
  const sort = p.get('o');
  return {
    q: p.get('q') ?? '',
    kind: KINDS.includes(kind as EntryKind) ? (kind as EntryKind) : 'all',
    domain: p.get('d') ?? 'all',
    tier: tier === '1' || tier === '2' || tier === '3' ? (Number(tier) as 1 | 2 | 3) : 'all',
    script,
    letter: (script === 'he' ? HE_LETTERS : EN_LETTERS).includes(letter) ? letter : '',
    inProject: p.get('p') === '1',
    sort: sort === 'he' || sort === 'en' ? sort : 'popular',
    view: p.get('v') === 'list' ? 'list' : 'cards',
  };
}

export function filtersToParams(f: Filters): URLSearchParams {
  const p = new URLSearchParams();
  if (f.q.trim()) p.set('q', f.q.trim());
  if (f.kind !== 'all') p.set('k', f.kind);
  if (f.domain !== 'all') p.set('d', f.domain);
  if (f.tier !== 'all') p.set('t', String(f.tier));
  if (f.letter) {
    p.set('s', f.script);
    p.set('l', f.letter);
  } else if (f.script === 'en') p.set('s', 'en');
  if (f.inProject) p.set('p', '1');
  if (f.sort !== 'popular') p.set('o', f.sort);
  if (f.view !== 'cards') p.set('v', f.view);
  return p;
}

/** The search text of an entry, normalised once (niqqud, final letters, case and punctuation folded like the build does). */
export function haystack(t: GlossaryTerm): { names: string; aliases: string; rest: string } {
  return {
    names: normalizeSearch(`${t.he} ${t.en} ${t.id}`),
    aliases: normalizeSearch(t.aliases.join(' ')),
    rest: normalizeSearch(t.short),
  };
}

/**
 * How well an entry matches a query: 0 means no match. Every word of the query must appear somewhere.
 * A name that equals the query ranks first, then a name that starts with it, then a name that contains it,
 * then an alias, then the one-line definition.
 */
export function matchScore(h: ReturnType<typeof haystack>, query: string): number {
  const q = normalizeSearch(query);
  if (!q) return 1;
  const words = q.split(' ');
  let score = 0;
  for (const w of words) {
    const inNames = h.names.includes(w);
    const inAliases = h.aliases.includes(w);
    const inRest = h.rest.includes(w);
    if (!inNames && !inAliases && !inRest) return 0;
    score += inNames ? 3 : inAliases ? 2 : 1;
  }
  if (h.names === q) score += 100;
  else if (h.names.startsWith(q) || h.names.split(' ').some((n) => n.startsWith(q))) score += 20;
  return score;
}

/** Editorial popularity: tier first, then what the repo uses, then what has an extended entry or lessons. Lower sorts first. */
export function popularityRank(t: GlossaryTerm): number {
  return t.tier * 100 - (t.in_project ? 30 : 0) - (t.has_long || t.long ? 20 : 0) - Math.min(t.lessons?.length ?? 0, 5) * 3;
}

const heSort = (t: GlossaryTerm) => t.he.replace(NIQQUD, '');
const collator = (loc: string) => new Intl.Collator(loc, { sensitivity: 'base', numeric: true });

export function compareBy(sort: SortKey): (a: GlossaryTerm, b: GlossaryTerm) => number {
  const he = collator('he');
  const en = collator('en');
  if (sort === 'he') return (a, b) => he.compare(heSort(a), heSort(b)) || en.compare(a.en, b.en);
  if (sort === 'en') return (a, b) => en.compare(a.en, b.en);
  return (a, b) => popularityRank(a) - popularityRank(b) || en.compare(a.en, b.en);
}

export interface Prepared {
  term: GlossaryTerm;
  h: ReturnType<typeof haystack>;
}

export const prepare = (terms: GlossaryTerm[]): Prepared[] => terms.map((term) => ({ term, h: haystack(term) }));

export function matchesLetter(t: GlossaryTerm, script: Script, letter: string): boolean {
  if (!letter) return true;
  return (script === 'he' ? hebrewInitial(t.he) : englishInitial(t.en)) === letter;
}

export function applyFilters(items: Prepared[], f: Filters): GlossaryTerm[] {
  const out: Array<{ t: GlossaryTerm; score: number }> = [];
  for (const { term: t, h } of items) {
    if (f.kind !== 'all' && t.kind !== f.kind) continue;
    if (f.domain !== 'all' && !t.domains.includes(f.domain)) continue;
    if (f.tier !== 'all' && t.tier !== f.tier) continue;
    if (f.inProject && !t.in_project) continue;
    if (!matchesLetter(t, f.script, f.letter)) continue;
    const score = matchScore(h, f.q);
    if (score === 0) continue;
    out.push({ t, score });
  }
  const cmp = compareBy(f.sort);
  // with a query the best match comes first; ties (and the no-query case) use the chosen sort
  out.sort((a, b) => (f.q.trim() ? b.score - a.score : 0) || cmp(a.t, b.t));
  return out.map((x) => x.t);
}

/** How many entries each letter has under the other filters, so empty letters can be dimmed. */
export function letterCounts(items: Prepared[], f: Filters, script: Script): Map<string, number> {
  const m = new Map<string, number>();
  const base: Filters = { ...f, letter: '', script };
  for (const t of applyFilters(items, base)) {
    const l = script === 'he' ? hebrewInitial(t.he) : englishInitial(t.en);
    if (l) m.set(l, (m.get(l) ?? 0) + 1);
  }
  return m;
}

/** Domains ordered as domains.yaml lists them, with how many entries each holds (under the other filters). */
export function domainCounts(items: Prepared[], f: Filters, domains: GlossaryDomain[]): Array<[GlossaryDomain, number]> {
  const counts = new Map<string, number>();
  for (const t of applyFilters(items, { ...f, domain: 'all' })) for (const d of t.domains) counts.set(d, (counts.get(d) ?? 0) + 1);
  return domains.map((d) => [d, counts.get(d.id) ?? 0] as [GlossaryDomain, number]);
}

/** The lifecycle colour of a domain, in the vocabulary of the UI cards. */
export function uiDomain(stage: string | undefined): Domain {
  switch (stage) {
    case 'entry':
      return 'foundations';
    case 'source':
      return 'generation';
    case 'ingestion':
    case 'storage':
    case 'processing':
    case 'serving':
      return stage;
    default:
      return 'cross';
  }
}

export function entryDomain(t: GlossaryTerm, domains: GlossaryDomain[]): { label: string; ui: Domain } {
  const d = domains.find((x) => x.id === t.domains[0]);
  return { label: d?.he ?? '', ui: uiDomain(d?.stage) };
}

/** Tools, languages and formats get a logo tile; terms and roles are text cards. */
export const hasLogo = (t: GlossaryTerm) => t.kind === 'tool' || t.kind === 'language' || t.kind === 'format';
