import type { SqlEngineKind } from '@/engines';

/**
 * Lesson widgets of the SQL academy. A lesson's front matter says `widget: sql-payments`; the lesson renderer looks the id
 * up here and mounts <SqlPlayground dataset=... starter=... />. The starter query comes from the lesson itself
 * (its "שחק עם זה" section), so one dataset can serve many lessons.
 */
export interface SqlWidget {
  dataset: string;
  engine: SqlEngineKind;
}

export const SQL_WIDGETS: Record<string, SqlWidget> = {
  'sql-payments': { dataset: 'payments', engine: 'sqlite' },
  'sql-agents': { dataset: 'agents', engine: 'sqlite' },
  'sql-commissions': { dataset: 'commissions', engine: 'sqlite' },
  'sql-chargebacks': { dataset: 'chargebacks', engine: 'sqlite' },
  'sql-fx': { dataset: 'fx', engine: 'sqlite' },
  'sql-agents-duckdb': { dataset: 'agents', engine: 'duckdb' },
  'sql-commissions-duckdb': { dataset: 'commissions', engine: 'duckdb' },
};

export function sqlWidget(id: string | undefined | null): SqlWidget | null {
  return (id && SQL_WIDGETS[id]) || null;
}
