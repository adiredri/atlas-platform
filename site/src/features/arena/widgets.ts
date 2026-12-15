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
  'sql-agents': { dataset: 'agents', engine: 'sqlite' },
  'sql-policies': { dataset: 'policies', engine: 'sqlite' },
  'sql-commissions': { dataset: 'commissions', engine: 'sqlite' },
  'sql-payments': { dataset: 'payments', engine: 'sqlite' },
  'sql-agent-history': { dataset: 'agent_history', engine: 'sqlite' },
  'sql-events': { dataset: 'events', engine: 'sqlite' },
  'sql-fx': { dataset: 'fx', engine: 'sqlite' },
  'sql-recon': { dataset: 'recon', engine: 'sqlite' },
  'sql-agent-history-duckdb': { dataset: 'agent_history', engine: 'duckdb' },
  'sql-recon-duckdb': { dataset: 'recon', engine: 'duckdb' },
  'sql-events-duckdb': { dataset: 'events', engine: 'duckdb' },
  'sql-commissions-duckdb': { dataset: 'commissions', engine: 'duckdb' },
  'sql-fx-duckdb': { dataset: 'fx', engine: 'duckdb' },
  'sql-agents-duckdb': { dataset: 'agents', engine: 'duckdb' },
};

export function sqlWidget(id: string | undefined | null): SqlWidget | null {
  return (id && SQL_WIDGETS[id]) || null;
}

/**
 * Lesson widgets of the Python academy. `py-play` is a plain runnable editor, `py-pandas` is the same with pandas
 * loaded up front. The starter code comes from the lesson's "play" section.
 */
export interface PyWidget {
  pandas: boolean;
}

export const PY_WIDGETS: Record<string, PyWidget> = {
  'py-play': { pandas: false },
  'py-pandas': { pandas: true },
};

export function pyWidget(id: string | undefined | null): PyWidget | null {
  return (id && PY_WIDGETS[id]) || null;
}
