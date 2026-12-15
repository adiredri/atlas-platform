import type {
  Cell,
  CheckOutcome,
  CheckSpec,
  CompareOptions,
  Diagnostic,
  DiagnosticWhen,
  ResultSet,
} from '../types';

/**
 * Answer checker for SQL and Python-table problems.
 *
 * `check(spec, userResult)` compares what the learner produced with the expected
 * result, then explains a wrong answer in Hebrew. It never reveals expected cell
 * values: counts of rows and columns are fine, values are not.
 *
 * Order of feedback for a wrong answer:
 * 1. the problem's own `diagnostics`, first match wins (known wrong answers);
 * 2. generic structural feedback: columns, row count, order, values.
 */

const DEFAULT_TOLERANCE = 1e-6;
const LOOSE_TOLERANCE = 0.01;

function toNumber(v: Cell): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') {
    const s = v.trim();
    if (s === '') return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Equality with numeric tolerance. Strings only match exactly, booleans match 1/0. */
export function cellsEqual(a: Cell, b: Cell, tolerance = DEFAULT_TOLERANCE): boolean {
  if (a === null || b === null) return a === b;
  if (typeof a === 'string' && typeof b === 'string') return a === b;
  const na = toNumber(a);
  const nb = toNumber(b);
  if (na !== null && nb !== null) {
    return Math.abs(na - nb) <= tolerance;
  }
  return a === b;
}

function rowsEqual(a: Cell[], b: Cell[], tol: number): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (!cellsEqual(a[i] as Cell, b[i] as Cell, tol)) return false;
  }
  return true;
}

function norm(name: string): string {
  return name.trim().toLowerCase();
}

/** Number of expected rows with no counterpart in `user`, matching as multisets. */
function unmatchedCount(expected: Cell[][], user: Cell[][], tol: number): number {
  const used = new Array<boolean>(user.length).fill(false);
  let unmatched = 0;
  for (const e of expected) {
    let found = false;
    for (let i = 0; i < user.length; i++) {
      if (!used[i] && rowsEqual(e, user[i] as Cell[], tol)) {
        used[i] = true;
        found = true;
        break;
      }
    }
    if (!found) unmatched++;
  }
  return unmatched;
}

function rowsOrdered(expected: Cell[][], user: Cell[][], tol: number): boolean {
  if (expected.length !== user.length) return false;
  return expected.every((e, i) => rowsEqual(e, user[i] as Cell[], tol));
}

function rowsUnordered(expected: Cell[][], user: Cell[][], tol: number): boolean {
  if (expected.length !== user.length) return false;
  return unmatchedCount(expected, user, tol) === 0;
}

/**
 * Reorder the user's columns to the expected order by name. Returns null when the
 * names do not line up (a different set, or duplicates).
 */
function alignColumns(expected: ResultSet, user: ResultSet): ResultSet | null {
  const idx = expected.columns.map((c) => user.columns.findIndex((u) => norm(u) === norm(c)));
  if (idx.some((i) => i < 0) || new Set(idx).size !== idx.length) return null;
  if (user.columns.length !== expected.columns.length) return null;
  return {
    columns: idx.map((i) => user.columns[i] as string),
    rows: user.rows.map((r) => idx.map((i) => r[i] as Cell)),
  };
}

interface Ctx {
  expected: ResultSet;
  user: ResultSet;
  tol: number;
  /** Same rows, different order. Computed once. */
  orderOnly: boolean;
}

function colIndex(user: ResultSet, name: string): number {
  return user.columns.findIndex((c) => norm(c) === norm(name));
}

function cmp(n: number, c: { eq?: number; ne?: number; gt?: number; lt?: number }): boolean {
  if (c.eq !== undefined && n !== c.eq) return false;
  if (c.ne !== undefined && n === c.ne) return false;
  if (c.gt !== undefined && !(n > c.gt)) return false;
  if (c.lt !== undefined && !(n < c.lt)) return false;
  return true;
}

export function evalWhen(when: DiagnosticWhen, ctx: Ctx): boolean {
  const { user, tol } = ctx;
  switch (when.type) {
    case 'column_count':
      return cmp(user.columns.length, when);
    case 'columns_missing':
      return when.names.some((n) => colIndex(user, n) < 0);
    case 'row_count':
      return cmp(user.rows.length, when);
    case 'cell': {
      const k = colIndex(user, when.key_col);
      const c = colIndex(user, when.col);
      if (k < 0 || c < 0) return false;
      const row = user.rows.find((r) => cellsEqual(r[k] as Cell, when.key, tol));
      return row !== undefined && cellsEqual(row[c] as Cell, when.equals, tol);
    }
    case 'contains_row':
      return user.rows.some((r) => rowsEqual(r, when.row, tol));
    case 'missing_row':
      return !user.rows.some((r) => rowsEqual(r, when.row, tol));
    case 'order_only':
      return ctx.orderOnly;
    case 'has_nulls': {
      if (when.col === undefined) return user.rows.some((r) => r.some((v) => v === null));
      const c = colIndex(user, when.col);
      return c >= 0 && user.rows.some((r) => r[c] === null);
    }
    case 'duplicate_rows': {
      for (let i = 0; i < user.rows.length; i++) {
        for (let j = i + 1; j < user.rows.length; j++) {
          if (rowsEqual(user.rows[i] as Cell[], user.rows[j] as Cell[], tol)) return true;
        }
      }
      return false;
    }
    case 'all':
      return when.of.every((w) => evalWhen(w, ctx));
    case 'any':
      return when.of.some((w) => evalWhen(w, ctx));
    default:
      return false;
  }
}

function tolerance(opts: CompareOptions): number {
  if (opts.tolerance !== undefined) return opts.tolerance;
  return opts.mode === 'tolerance' ? LOOSE_TOLERANCE : DEFAULT_TOLERANCE;
}

function out(kind: CheckOutcome['kind'], message_he: string, diagnosticIndex?: number): CheckOutcome {
  const ok = kind === 'correct';
  return diagnosticIndex === undefined
    ? { ok, kind, message_he }
    : { ok, kind, message_he, diagnosticIndex };
}

export function check(spec: CheckSpec, userResult: ResultSet | null | undefined): CheckOutcome {
  if (!userResult || userResult.columns.length === 0) {
    return out('no_result', 'השאילתה לא החזירה טבלה. כתבו שאילתת SELECT והריצו אותה לפני הבדיקה.');
  }
  const opts = spec.compare ?? {};
  const mode = opts.mode ?? 'unordered';
  const tol = tolerance(opts);
  const expected = spec.expected;

  // Align columns first, so a pure column-order difference is judged on its own terms.
  let user = userResult;
  const sameCount = user.columns.length === expected.columns.length;
  if (sameCount && opts.ignore_column_order && !opts.ignore_column_names) {
    const aligned = alignColumns(expected, user);
    if (aligned) user = aligned;
  }

  const namesOk =
    opts.ignore_column_names === true ||
    (sameCount && expected.columns.every((c, i) => norm(c) === norm(user.columns[i] as string)));

  const rowsOk = sameCount
    ? mode === 'ordered'
      ? rowsOrdered(expected.rows, user.rows, tol)
      : rowsUnordered(expected.rows, user.rows, tol)
    : false;

  if (sameCount && namesOk && rowsOk) {
    return out('correct', 'נכון! התוצאה תואמת בדיוק למה שציפינו לו.');
  }

  const orderOnly =
    sameCount &&
    mode === 'ordered' &&
    expected.rows.length === user.rows.length &&
    rowsUnordered(expected.rows, user.rows, tol);

  const ctx: Ctx = { expected, user, tol, orderOnly };

  // 1. The problem's own diagnostics.
  const diags: Diagnostic[] = spec.diagnostics ?? [];
  for (let i = 0; i < diags.length; i++) {
    const d = diags[i] as Diagnostic;
    if (evalWhen(d.when, ctx)) return out('diagnostic', d.message_he, i);
  }

  // 2. Generic structural feedback.
  if (!sameCount) {
    return out(
      'column_count',
      `צריך להחזיר ${expected.columns.length} עמודות, והחזרתם ${user.columns.length}. בדקו את רשימת ה-SELECT.`,
    );
  }
  if (!namesOk) {
    const wanted = expected.columns.map((c) => norm(c));
    const missing = wanted.filter((c) => !user.columns.some((u) => norm(u) === c));
    if (missing.length === 0 && opts.ignore_column_order !== true) {
      return out('column_names', 'העמודות הנכונות נמצאות, אבל לא בסדר הנדרש. סדרו את רשימת ה-SELECT מחדש.');
    }
    return out(
      'column_names',
      `שמות העמודות לא תואמים. חסרות עמודות בשם: ${missing.join(', ')}. השתמשו ב-AS כדי לקרוא להן בשם הנכון.`,
    );
  }
  if (expected.rows.length !== user.rows.length) {
    const more = user.rows.length > expected.rows.length;
    return out(
      'row_count',
      `צריכות להיות ${expected.rows.length} שורות, וקיבלתם ${user.rows.length}. ${
        more
          ? 'יש שורות מיותרות: בדקו את תנאי הסינון, או כפילויות אחרי JOIN.'
          : 'חסרות שורות: בדקו את תנאי הסינון, או JOIN שמשמיט שורות.'
      }`,
    );
  }
  if (orderOnly) {
    return out('order', 'הערכים נכונים, אבל הסדר לא. הוסיפו או תקנו את ה-ORDER BY.');
  }
  const bad = unmatchedCount(expected.rows, user.rows, tol);
  return out(
    'values',
    `${bad} מתוך ${expected.rows.length} שורות לא תואמות לתוצאה הצפויה. בדקו את החישוב, את הסינון ואת הקיבוץ.`,
  );
}
