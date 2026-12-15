import type { Cell, CheckSpec, CompareOptions, DatasetSpec, Diagnostic, DiagnosticWhen, SqlEngineKind } from '@/engines';

/**
 * What the build writes into `content/problems-N.json` (course/schema/problem.schema.json) and what the
 * arena works with. `normalizeProblem` is the only place that knows the raw shape, so a schema change
 * touches one function.
 */

export type Difficulty = 'easy' | 'medium' | 'hard';

interface RawTable {
  name?: string;
  columns: Array<{ name: string; type: string }>;
  rows: Cell[][];
}

export interface RawProblem {
  id: string;
  lang: 'sql' | 'python' | 'design';
  title_he: string;
  difficulty: Difficulty;
  topics: string[];
  interview: boolean;
  roles?: string[];
  prompt: string;
  engine?: SqlEngineKind;
  dataset?: string;
  inline_dataset?: { tables: RawTable[] | Record<string, RawTable>; title_he?: string; setup_sql?: string[] };
  /** older shape: tables inside `setup` */
  setup?: { tables?: RawTable[]; dataset?: string };
  starter?: string;
  /** python: code run before / after the learner's code, in the same namespace (never shown) */
  python_prelude?: string;
  python_epilogue?: string;
  hints: string[];
  solution: string;
  expected?: { columns: string[]; rows: Cell[][]; compare?: string; tolerance?: number };
  compare?: { mode?: string; tolerance?: number; ignore_column_names?: boolean; ignore_column_order?: boolean };
  diagnostics?: Array<{ when: Record<string, unknown>; message_he: string }>;
  explanation: string;
  interviewer_checks?: string;
  spark_note?: string;
  lessons?: string[];
}

export type ArenaLang = 'sql' | 'python';

export interface ArenaProblem {
  id: string;
  lang: ArenaLang;
  number: number;
  title: string;
  difficulty: Difficulty;
  topics: string[];
  interview: boolean;
  prompt: string;
  engine: SqlEngineKind;
  /** a shared dataset to fetch, or null when the problem carries its own tables */
  datasetName: string | null;
  inlineDataset: DatasetSpec | null;
  starter: string;
  /** python problems only */
  pythonPrelude: string;
  pythonEpilogue: string;
  hints: string[];
  solution: string;
  explanation: string;
  interviewerChecks: string | null;
  sparkNote: string | null;
  lessons: string[];
  check: CheckSpec;
}

const TYPE_MAP: Record<string, DatasetSpec['tables'][string]['columns'][number]['type']> = {
  INTEGER: 'INTEGER',
  BIGINT: 'INTEGER',
  DOUBLE: 'REAL',
  REAL: 'REAL',
  'DECIMAL(12,2)': 'REAL',
  VARCHAR: 'TEXT',
  TEXT: 'TEXT',
  DATE: 'DATE',
  TIMESTAMP: 'TIMESTAMP',
  BOOLEAN: 'BOOLEAN',
};

export function toDatasetSpec(name: string, raw: NonNullable<RawProblem['inline_dataset']>): DatasetSpec {
  const list: RawTable[] = Array.isArray(raw.tables) ? raw.tables : Object.entries(raw.tables).map(([n, t]) => ({ ...t, name: n }));
  const tables: DatasetSpec['tables'] = {};
  for (const t of list) {
    if (!t.name) throw new Error(`${name}: a table without a name`);
    tables[t.name] = {
      columns: t.columns.map((c) => ({ name: c.name, type: TYPE_MAP[c.type.toUpperCase()] ?? 'TEXT' })),
      rows: t.rows,
    };
  }
  return { name, tables, ...(raw.setup_sql ? { setup_sql: raw.setup_sql } : {}), ...(raw.title_he ? { title_he: raw.title_he } : {}) };
}

/** The legacy `when: {row_count, column_count, cell}` form and the engine's `{type}` form both end up as a DiagnosticWhen. */
export function toDiagnosticWhen(when: Record<string, unknown>, firstColumn: string): DiagnosticWhen {
  if (typeof when.type === 'string') return when as unknown as DiagnosticWhen;
  const parts: DiagnosticWhen[] = [];
  if (typeof when.row_count === 'number') parts.push({ type: 'row_count', eq: when.row_count });
  if (typeof when.column_count === 'number') parts.push({ type: 'column_count', eq: when.column_count });
  const cell = when.cell as { key: Cell; column: string; equals: Cell } | undefined;
  if (cell) parts.push({ type: 'cell', key_col: firstColumn, key: cell.key, col: cell.column, equals: cell.equals });
  if (when.order_only === true) parts.push({ type: 'order_only' });
  if (when.duplicate_rows === true) parts.push({ type: 'duplicate_rows' });
  if (when.has_nulls !== undefined && when.has_nulls !== false) parts.push(typeof when.has_nulls === 'string' ? { type: 'has_nulls', col: when.has_nulls } : { type: 'has_nulls' });
  return parts.length === 1 ? (parts[0] as DiagnosticWhen) : { type: 'all', of: parts };
}

function compareOptions(raw: RawProblem): CompareOptions {
  const expectedMode = raw.expected?.compare;
  const c = raw.compare ?? {};
  const mode = (c.mode ?? expectedMode ?? 'unordered') as CompareOptions['mode'];
  const tolerance = c.tolerance ?? raw.expected?.tolerance;
  return {
    mode,
    ...(tolerance !== undefined ? { tolerance } : {}),
    ...(c.ignore_column_names ? { ignore_column_names: true } : {}),
    ...(c.ignore_column_order ? { ignore_column_order: true } : {}),
  };
}

export function problemNumber(id: string): number {
  const m = /-(\d+)$/.exec(id);
  return m ? Number(m[1]) : 0;
}

export function normalizeProblem(raw: RawProblem): ArenaProblem {
  if (raw.lang !== 'sql' && raw.lang !== 'python') throw new Error(`${raw.id}: the arena only runs sql and python problems`);
  if (!raw.expected) throw new Error(`${raw.id}: missing expected result`);
  const datasetName = raw.dataset ?? raw.setup?.dataset ?? null;
  const inlineRaw = raw.inline_dataset ?? (raw.setup?.tables ? { tables: raw.setup.tables } : null);
  const first = raw.expected.columns[0] ?? '';
  const diagnostics: Diagnostic[] = (raw.diagnostics ?? []).map((d) => ({ when: toDiagnosticWhen(d.when, first), message_he: d.message_he }));
  return {
    id: raw.id,
    lang: raw.lang,
    number: problemNumber(raw.id),
    title: raw.title_he,
    difficulty: raw.difficulty,
    topics: raw.topics,
    interview: raw.interview,
    prompt: raw.prompt,
    engine: raw.engine ?? 'sqlite',
    datasetName,
    inlineDataset: inlineRaw ? toDatasetSpec(raw.id, inlineRaw) : null,
    starter: raw.starter ?? '',
    pythonPrelude: raw.python_prelude ?? '',
    pythonEpilogue: raw.python_epilogue ?? '',
    hints: raw.hints,
    solution: raw.solution.trim(),
    explanation: raw.explanation,
    interviewerChecks: raw.interviewer_checks ?? null,
    sparkNote: raw.spark_note ?? null,
    lessons: raw.lessons ?? [],
    check: {
      expected: { columns: raw.expected.columns, rows: raw.expected.rows },
      compare: compareOptions(raw),
      diagnostics,
    },
  };
}

export const LANG_LABEL = { sql: 'SQL', python: 'Python' } as const satisfies Record<ArenaLang, string>;

/** Minutes allowed in interview mode. */
export const INTERVIEW_MINUTES: Record<Difficulty, number> = { easy: 10, medium: 20, hard: 30 };

export const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: 'קל', medium: 'בינוני', hard: 'קשה' };
