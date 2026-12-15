import type { RawProblem } from './problem';

/** A small problem in the shape the build writes, used by tests. Mirrors the golden example sql-017. */
export const RAW_17: RawProblem = {
  id: 'sql-017',
  lang: 'sql',
  title_he: 'תשלומים נטו אחרי הסרת כפילויות',
  difficulty: 'medium',
  topics: ['window-function', 'deduplication'],
  interview: true,
  prompt: 'לכל סוכן חשבו את `net_paid` לתקופה 2026-11.\n\nהחזירו agent_id ו-net_paid.',
  engine: 'sqlite',
  dataset: 'payments',
  starter: 'SELECT 1;',
  hints: ['רמז ראשון', 'רמז שני', 'רמז שלישי'],
  solution: "SELECT agent_id, 1 AS net_paid FROM payments;\n",
  expected: { columns: ['agent_id', 'net_paid'], rows: [['AGT001', 1200]] },
  compare: { mode: 'ordered' },
  diagnostics: [
    { when: { cell: { key: 'AGT001', column: 'net_paid', equals: 2400 } } as Record<string, unknown>, message_he: 'נספר פעמיים.' },
    { when: { column_count: 1 } as Record<string, unknown>, message_he: 'צריך שתי עמודות.' },
  ],
  explanation: 'ה-CTE בוחר גרסה אחת לכל תשלום.',
  interviewer_checks: 'שזיהיתם כפילויות.',
  spark_note: 'ב-Databricks אפשר QUALIFY.',
  lessons: ['m22-l7'],
};

export const RAW_18: RawProblem = { ...RAW_17, id: 'sql-018', title_he: 'שאלה שנייה', difficulty: 'easy', topics: ['join'], interview: false, lessons: ['m21-l4'] };
