export interface WeakFact {
  user_id: string;
  skill: string;
  term: string;
  status: 'open' | 'closed';
  score: number;
}
export interface ProblemLite {
  id: string;
  lang: 'sql' | 'python';
  difficulty: 'easy' | 'medium' | 'hard';
  topics: string[];
  title?: string;
  number?: number;
}

export interface Common {
  /** a term id, or a skill id when the weak spot has no term */
  key: string;
  isTerm: boolean;
  users: number;
  score: number;
}

/** The weakness most of the group shares: most people with it open, then the larger total score, then alphabetical. */
export function commonWeakness(rows: readonly WeakFact[]): Common | null {
  const by = new Map<string, { isTerm: boolean; users: Set<string>; score: number }>();
  for (const r of rows) {
    if (r.status !== 'open') continue;
    const key = r.term || r.skill;
    const cur = by.get(key) ?? { isTerm: Boolean(r.term), users: new Set<string>(), score: 0 };
    cur.users.add(r.user_id);
    cur.score += r.score;
    by.set(key, cur);
  }
  const all = [...by.entries()].map(([key, v]) => ({ key, isTerm: v.isTerm, users: v.users.size, score: v.score }));
  all.sort((a, b) => b.users - a.users || b.score - a.score || a.key.localeCompare(b.key));
  return all[0] ?? null;
}

const LEVEL = { medium: 0, easy: 1, hard: 2 } as const;
const byFit = (a: ProblemLite, b: ProblemLite) => LEVEL[a.difficulty] - LEVEL[b.difficulty] || a.id.localeCompare(b.id);

export interface WeeklyPick {
  problem: ProblemLite | null;
  reason: 'weakness' | 'fallback' | 'none';
  /** the shared weakness behind the pick, when there is one */
  common: Common | null;
}

/**
 * The weekly challenge problem, chosen from the group's most common weak spot: a medium problem on that topic that the picker
 * has not solved. Without a usable weakness it falls back to the first unsolved medium SQL problem, so the page is never empty.
 * Only the first member to open the page in a week decides; the server keeps that choice for everyone.
 */
export function pickWeeklyProblem(problems: readonly ProblemLite[], weak: readonly WeakFact[], solved: ReadonlySet<string>): WeeklyPick {
  const open = problems.filter((p) => !solved.has(p.id));
  const common = commonWeakness(weak);
  if (common) {
    const hit = open.filter((p) => (common.isTerm ? p.topics.includes(common.key) : p.lang === common.key)).sort(byFit)[0];
    if (hit) return { problem: hit, reason: 'weakness', common };
  }
  const fallback = open.filter((p) => p.lang === 'sql').sort(byFit)[0] ?? open.sort(byFit)[0] ?? null;
  return { problem: fallback, reason: fallback ? 'fallback' : 'none', common };
}

/** The Sunday that starts the week of `now` (the weekly challenge's `week_start`), in the browser's time zone. */
export function sundayOf(now: Date): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
