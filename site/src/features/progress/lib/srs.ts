/** Leitner boxes, the same rules as the server (backend migration 2): 5 boxes, intervals 1, 2, 4, 8, 16 days. */
export const BOX_DAYS = [1, 2, 4, 8, 16] as const;
export const BOX_NAMES_HE = ['קופסה 1 (מחר)', 'קופסה 2 (יומיים)', 'קופסה 3 (4 ימים)', 'קופסה 4 (שבוע)', 'קופסה 5 (חודש)'] as const;

export interface CardRow {
  card_id: string;
  box: number;
  due_at: string;
}

/** The box after a review. A wrong answer always returns to box 1. A first review of an unknown card stays in box 1. */
export function nextBox(box: number | null, correct: boolean): number {
  if (!correct) return 1;
  return Math.min(5, (box ?? 1) + (box === null ? 0 : 1));
}

export const dueAfter = (box: number, from: Date): Date => new Date(from.getTime() + BOX_DAYS[box - 1]! * 86_400_000);

/** Cards due now, oldest due date first, with the lowest boxes first on ties. */
export function dueCards<T extends CardRow>(cards: readonly T[], now: Date, limit = Infinity): T[] {
  return cards
    .filter((c) => new Date(c.due_at).getTime() <= now.getTime())
    .sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime() || a.box - b.box || a.card_id.localeCompare(b.card_id))
    .slice(0, limit);
}

export function boxCounts(cards: readonly CardRow[]): number[] {
  const out = [0, 0, 0, 0, 0];
  for (const c of cards) if (c.box >= 1 && c.box <= 5) out[c.box - 1]!++;
  return out;
}

/** Card id conventions: `t:<term>` a glossary term, `lq:<lesson>` a lesson's interview question, `iq-...` a bank question. */
export type CardKind = 'term' | 'lesson-question' | 'bank-question' | 'other';
export function cardKind(id: string): CardKind {
  if (id.startsWith('t:')) return 'term';
  if (id.startsWith('lq:')) return 'lesson-question';
  if (id.startsWith('iq-')) return 'bank-question';
  return 'other';
}
export const termCard = (termId: string) => `t:${termId}`;
export const lessonQuestionCard = (lessonId: string) => `lq:${lessonId}`;
