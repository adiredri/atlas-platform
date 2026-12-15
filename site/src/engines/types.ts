/**
 * Shared types for the in-browser engines (SQL, Python) and the answer checker.
 * Pure types: no runtime code, no dependencies.
 */

/** A single cell of a result set. Engines normalise everything to these four. */
export type Cell = string | number | boolean | null;

export interface ResultSet {
  columns: string[];
  rows: Cell[][];
}

/** What every engine call resolves with. Engines never throw for user mistakes. */
export interface SqlResult extends ResultSet {
  /** Short Hebrew explanation of what went wrong, or null on success. */
  error_he: string | null;
  /** The engine's original message, for the "show technical details" fold. */
  error_raw: string | null;
  /** Wall-clock milliseconds spent running the statement(s). */
  ms: number;
  /** True when the row cap cut the result short. */
  truncated: boolean;
  /** Rows the statement produced, before the cap. */
  rowCount: number;
}

export type SqlEngineKind = 'sqlite' | 'duckdb';

/** Column types a dataset may use. Portable across SQLite and DuckDB. */
export type DatasetColumnType = 'TEXT' | 'INTEGER' | 'REAL' | 'DATE' | 'TIMESTAMP' | 'BOOLEAN';

export interface DatasetTable {
  columns: { name: string; type: DatasetColumnType }[];
  rows: Cell[][];
}

/**
 * A small project-shaped dataset: payments, agents (SCD2), policies, chargebacks, fx.
 * Lives in `content/datasets/<name>.json` as one of the artifact's own files.
 */
export interface DatasetSpec {
  name: string;
  /** Hebrew one-liner shown above the schema panel. */
  title_he?: string;
  tables: Record<string, DatasetTable>;
  /** Extra statements run after the tables load (views, indexes). Portable SQL only. */
  setup_sql?: string[];
}

export interface PythonResult {
  /** Everything printed to stdout. */
  stdout: string;
  /** Everything printed to stderr. */
  stderr: string;
  /** repr() of the value of the last expression, or null. */
  result: string | null;
  error_he: string | null;
  error_raw: string | null;
  ms: number;
}

export type EnginePhase = 'download' | 'compile' | 'init' | 'packages' | 'dataset' | 'ready';

export interface EngineProgress {
  phase: EnginePhase;
  /** Bytes, when known. */
  loaded?: number;
  total?: number;
  /** What is being loaded, for the progress label. */
  label?: string;
}

/** A diagnostic's condition. Declarative so it can live in YAML and be validated by a schema. */
export type DiagnosticWhen =
  | { type: 'column_count'; eq?: number; ne?: number }
  | { type: 'columns_missing'; names: string[] }
  | { type: 'row_count'; eq?: number; ne?: number; gt?: number; lt?: number }
  /** A row whose `key_col` equals `key` has `col` equal to `equals`. */
  | { type: 'cell'; key_col: string; key: Cell; col: string; equals: Cell }
  | { type: 'contains_row'; row: Cell[] }
  | { type: 'missing_row'; row: Cell[] }
  /** Same rows as expected, in a different order. */
  | { type: 'order_only' }
  | { type: 'has_nulls'; col?: string }
  | { type: 'duplicate_rows' }
  | { type: 'all'; of: DiagnosticWhen[] }
  | { type: 'any'; of: DiagnosticWhen[] };

export interface Diagnostic {
  when: DiagnosticWhen;
  message_he: string;
}

export interface CompareOptions {
  /**
   * ordered: rows must match in order.
   * unordered: rows match as a multiset.
   * tolerance: unordered, with numeric tolerance (default 0.01).
   */
  mode?: 'ordered' | 'unordered' | 'tolerance';
  /** Absolute tolerance for numbers. Default 1e-6, or 0.01 in `tolerance` mode. */
  tolerance?: number;
  ignore_column_names?: boolean;
  ignore_column_order?: boolean;
}

/** The part of a problem the checker needs (the rest of the schema is WS-B's). */
export interface CheckSpec {
  expected: ResultSet;
  compare?: CompareOptions;
  diagnostics?: Diagnostic[];
}

export type CheckKind =
  | 'correct'
  | 'diagnostic'
  | 'no_result'
  | 'column_count'
  | 'column_names'
  | 'row_count'
  | 'order'
  | 'values';

export interface CheckOutcome {
  ok: boolean;
  kind: CheckKind;
  /** Hebrew feedback, safe to show to the learner. Never contains the expected values. */
  message_he: string;
  /** Index of the matched custom diagnostic, when kind === 'diagnostic'. */
  diagnosticIndex?: number;
}
