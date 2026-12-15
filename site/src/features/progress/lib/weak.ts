import type { WeakRow } from './types';

/** Open weak spots, highest score first (ties: the most recent mistake first). */
export function topWeakSpots(rows: readonly WeakRow[], n = 5): WeakRow[] {
  return rows
    .filter((r) => r.status === 'open' && r.score > 0)
    .sort((a, b) => b.score - a.score || b.last_event_at.localeCompare(a.last_event_at) || a.skill.localeCompare(b.skill))
    .slice(0, n);
}

/** A short reason in Hebrew: "3 טעויות, רמז אחד". */
export function weakReasonHe(r: Pick<WeakRow, 'wrong_count' | 'hint_count' | 'lapse_count' | 'correct_days'>): string {
  const parts: string[] = [];
  if (r.wrong_count) parts.push(r.wrong_count === 1 ? 'טעות אחת' : `${r.wrong_count} טעויות`);
  if (r.lapse_count) parts.push(r.lapse_count === 1 ? 'חזרה שנכשלה' : `${r.lapse_count} חזרות שנכשלו`);
  if (r.hint_count) parts.push(r.hint_count === 1 ? 'רמז אחד' : `${r.hint_count} רמזים`);
  const base = parts.join(', ') || 'סימנתי לתרגול';
  return r.correct_days > 0 ? `${base}. ${r.correct_days} מתוך 3 תשובות נכונות בימים שונים` : base;
}

export interface PracticeItem {
  id: string;
  skill: string;
  term: string;
}

/**
 * A set of up to `size` short questions built from the weak spots: round-robin over the spots by score, taking the
 * questions that match the spot's term first and its skill after. Every question appears once. The returned item carries
 * the term of the spot it serves, so a right answer counts toward closing exactly that spot.
 */
export function buildPracticeSet(spots: readonly WeakRow[], pool: readonly PracticeItem[], size = 10): PracticeItem[] {
  const ranked = topWeakSpots(spots, 20);
  const queues = ranked.map((s) => {
    const exact = pool.filter((p) => p.skill === s.skill && s.term && p.term === s.term);
    const bySkill = pool.filter((p) => p.skill === s.skill && !exact.includes(p));
    return { term: s.term, items: [...exact, ...bySkill] };
  });
  const picked: PracticeItem[] = [];
  const seen = new Set<string>();
  let progress = true;
  while (picked.length < size && progress) {
    progress = false;
    for (const q of queues) {
      while (q.items.length && seen.has(q.items[0]!.id)) q.items.shift();
      const next = q.items.shift();
      if (!next) continue;
      seen.add(next.id);
      picked.push({ ...next, term: q.term });
      progress = true;
      if (picked.length >= size) break;
    }
  }
  return picked;
}
