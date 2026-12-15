import type { Domain } from '@/ui';
import type { Person } from './types';

/** Divisions share the seven domain colours of the site. A colour is never the only signal: the division name is always shown. */
export const DIVISION_DOMAIN: Record<string, Domain> = {
  exec: 'cross',
  product: 'foundations',
  rnd: 'processing',
  data: 'storage',
  delivery: 'ingestion',
  business: 'generation',
  finance: 'serving',
  legal: 'cross',
  it: 'processing',
};
export const divisionDomain = (id: string): Domain => DIVISION_DOMAIN[id] ?? 'cross';

/** The first letters of a Hebrew or Latin name, for an avatar with no portrait. */
export function initials(name: string): string {
  const parts = name.replace(/["״'׳]/g, '').split(/[\s־-]+/).filter(Boolean);
  const letters = parts.slice(0, 2).map((p) => Array.from(p)[0] ?? '');
  return letters.join('');
}

export type ChildMap = Map<string | null, Person[]>;

export function childMap(people: Person[]): ChildMap {
  const m: ChildMap = new Map();
  for (const p of people) {
    const list = m.get(p.reports_to) ?? [];
    list.push(p);
    m.set(p.reports_to, list);
  }
  for (const list of m.values()) list.sort((a, b) => a.order - b.order);
  return m;
}

/** From a person up to the top: [person, boss, boss's boss, ...]. */
export function chainUp(byId: Map<string, Person>, id: string): Person[] {
  const out: Person[] = [];
  let cur = byId.get(id);
  while (cur && !out.includes(cur)) {
    out.push(cur);
    cur = cur.reports_to ? byId.get(cur.reports_to) : undefined;
  }
  return out;
}

export interface FilterResult {
  /** people who match the filters */
  match: Set<string>;
  /** matches plus every boss above them: the tree keeps these so a match is never orphaned */
  show: Set<string>;
}

export function filterPeople(
  people: Person[],
  byId: Map<string, Person>,
  roleDivision: (role: string) => string | undefined,
  roleText: (role: string) => string,
  divisions: ReadonlySet<string>,
  query: string,
): FilterResult | null {
  const q = query.trim().toLowerCase();
  if (divisions.size === 0 && !q) return null;
  const match = new Set<string>();
  for (const p of people) {
    const div = roleDivision(p.role);
    if (divisions.size > 0 && (!div || !divisions.has(div))) continue;
    if (q && !`${p.name_he} ${roleText(p.role)}`.toLowerCase().includes(q)) continue;
    match.add(p.id);
  }
  const show = new Set<string>();
  for (const id of match) for (const up of chainUp(byId, id)) show.add(up.id);
  return { match, show };
}

/** Ids open when the page first loads: the top person and the next level, so the shape of the company shows at once. */
export function defaultExpanded(children: ChildMap, depth = 1): Set<string> {
  const out = new Set<string>();
  const walk = (id: string | null, d: number) => {
    for (const p of children.get(id) ?? []) {
      if (d < depth) {
        out.add(p.id);
        walk(p.id, d + 1);
      }
    }
  };
  walk(null, 0);
  return out;
}

/** The ids in the order they appear on screen (depth first), skipping branches that are closed or filtered out. */
export function visibleOrder(children: ChildMap, expanded: ReadonlySet<string>, show: ReadonlySet<string> | null): string[] {
  const out: string[] = [];
  const walk = (id: string | null) => {
    for (const p of children.get(id) ?? []) {
      if (show && !show.has(p.id)) continue;
      out.push(p.id);
      if (expanded.has(p.id)) walk(p.id);
    }
  };
  walk(null);
  return out;
}

/** Ids to open so that every filtered match is visible. */
export function expandToShow(byId: Map<string, Person>, match: ReadonlySet<string>): Set<string> {
  const out = new Set<string>();
  for (const id of match) for (const up of chainUp(byId, id).slice(1)) out.add(up.id);
  return out;
}

export const downloadName = (id: string) => `${id}-template.md`;

/** The level a score places the learner at: 5 or fewer right is simple, 6 to 8 normal, 9 or more advanced (of the 10 scored questions). */
export function levelForScore(right: number): 'simple' | 'normal' | 'advanced' {
  return right >= 9 ? 'advanced' : right >= 6 ? 'normal' : 'simple';
}
