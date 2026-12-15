import type { SqlEngineKind } from '../types';

/**
 * Hebrew explanations for the most common SQL errors, for SQLite and DuckDB.
 * Each rule: a pattern on the engine's message, and a short explanation that
 * points at the likely cause. `$1`, `$2` are capture groups from the pattern.
 * Identifiers and keywords inside the explanation stay as they were written;
 * the UI isolates them with <Ltr>/iso().
 */

interface Rule {
  re: RegExp;
  he: string;
  /** Limit the rule to one engine. */
  engine?: SqlEngineKind;
}

export const SQL_ERROR_RULES: Rule[] = [
  // ---- Names that do not exist ----
  { re: /no such table: (\S+)/i, engine: 'sqlite', he: 'הטבלה $1 לא קיימת. בדקו את האיות, ואת רשימת הטבלאות בפאנל הסכמה.' },
  { re: /Table with name (\S+) does not exist/i, engine: 'duckdb', he: 'הטבלה $1 לא קיימת. בדקו את האיות, ואת רשימת הטבלאות בפאנל הסכמה.' },
  { re: /no such column: (\S+)/i, engine: 'sqlite', he: 'העמודה $1 לא קיימת בטבלאות של השאילתה. בדקו איות, ושהטבלה שלה מופיעה ב-FROM או ב-JOIN.' },
  { re: /Referenced column "([^"]+)" not found in FROM clause/i, engine: 'duckdb', he: 'העמודה $1 לא קיימת בטבלאות של השאילתה. בדקו איות, ושהטבלה שלה מופיעה ב-FROM או ב-JOIN.' },
  { re: /Referenced table "([^"]+)" not found/i, engine: 'duckdb', he: 'הכינוי $1 לא מוגדר ב-FROM. בדקו את הכינויים של הטבלאות.' },
  { re: /no such function: (\S+)/i, engine: 'sqlite', he: 'הפונקציה $1 לא קיימת ב-SQLite. לכל מנוע יש פונקציות משלו: בדקו אם יש שם אחר, או עברו למנוע DuckDB.' },
  { re: /Scalar Function with name (\S+) does not exist/i, engine: 'duckdb', he: 'הפונקציה $1 לא קיימת ב-DuckDB. בדקו את האיות או חפשו שם אחר לאותה פעולה.' },
  { re: /Aggregate Function with name (\S+) does not exist/i, engine: 'duckdb', he: 'פונקציית הצבירה $1 לא קיימת ב-DuckDB. בדקו את האיות.' },
  { re: /No function matches the given name and argument types '([^']+)'/i, engine: 'duckdb', he: 'הפונקציה $1 לא מקבלת סוגי נתונים כאלה. נסו המרה עם CAST לסוג המתאים.' },
  { re: /wrong number of arguments to function (\S+?)\(\)/i, engine: 'sqlite', he: 'מספר הארגומנטים לפונקציה $1 לא נכון. בדקו את החתימה שלה.' },
  { re: /table (\S+) already exists/i, engine: 'sqlite', he: 'הטבלה $1 כבר קיימת. בחרו שם אחר או מחקו אותה קודם.' },
  { re: /Table with name (\S+) already exists/i, engine: 'duckdb', he: 'הטבלה $1 כבר קיימת. בחרו שם אחר או מחקו אותה קודם.' },

  // ---- Ambiguity ----
  { re: /ambiguous column name: (\S+)/i, engine: 'sqlite', he: 'העמודה $1 מופיעה ביותר מטבלה אחת. הוסיפו קידומת עם כינוי הטבלה, למשל t.$1.' },
  { re: /Ambiguous reference to column name "([^"]+)"/i, engine: 'duckdb', he: 'העמודה $1 מופיעה ביותר מטבלה אחת. הוסיפו קידומת עם כינוי הטבלה, למשל t.$1.' },

  // ---- Syntax ----
  { re: /near "(QUALIFY)": syntax error/i, engine: 'sqlite', he: 'QUALIFY לא קיים ב-SQLite. אפשר לעטוף את השאילתה ב-CTE ולסנן עם WHERE על פונקציית החלון, או לעבור למנוע DuckDB.' },
  { re: /near "(MERGE)": syntax error/i, engine: 'sqlite', he: 'MERGE לא קיים ב-SQLite. כאן משתמשים ב-INSERT ... ON CONFLICT DO UPDATE, או עוברים למנוע DuckDB.' },
  { re: /near "(PIVOT|UNPIVOT)": syntax error/i, engine: 'sqlite', he: '$1 לא קיים ב-SQLite. אפשר לבנות את אותה תוצאה עם CASE ו-GROUP BY, או לעבור למנוע DuckDB.' },
  { re: /near "([^"]*)": syntax error/i, engine: 'sqlite', he: 'שגיאת תחביר ליד "$1". בדקו פסיק חסר או מיותר, סוגריים שלא נסגרו, או מילת מפתח שנכתבה במקום הלא נכון.' },
  { re: /syntax error at or near "([^"]*)"/i, engine: 'duckdb', he: 'שגיאת תחביר ליד "$1". בדקו פסיק חסר או מיותר, סוגריים שלא נסגרו, או מילת מפתח שנכתבה במקום הלא נכון.' },
  { re: /syntax error at end of input/i, engine: 'duckdb', he: 'השאילתה נגמרה באמצע. בדקו שלא חסר חלק, למשל סוגר או ביטוי אחרי AND.' },
  { re: /incomplete input/i, engine: 'sqlite', he: 'השאילתה נגמרה באמצע. בדקו שלא חסר חלק, למשל סוגר או ביטוי אחרי AND.' },
  { re: /unrecognized token: "([^"]*)"/i, engine: 'sqlite', he: 'התו או הרצף "$1" לא מוכר. בדקו מרכאות שלא נסגרו או תו מיוחד שהודבק בטעות.' },
  { re: /unterminated quoted string|unterminated string/i, he: 'מחרוזת בגרשיים לא נסגרה. בדקו שלכל גרש פותח יש גרש סוגר.' },
  { re: /You can only execute one statement at a time/i, he: 'אפשר להריץ רק שאילתה אחת בכל פעם.' },
  { re: /no tables specified/i, engine: 'sqlite', he: 'חסר FROM: השאילתה משתמשת בעמודות אבל לא אמרה מאיזו טבלה.' },

  // ---- Grouping and aggregation ----
  { re: /misuse of aggregate: (\S+?)\(\)/i, engine: 'sqlite', he: 'הפונקציה $1 היא פונקציית צבירה ואי אפשר להשתמש בה כאן. לסינון לפי תוצאת צבירה משתמשים ב-HAVING, לא ב-WHERE.' },
  { re: /aggregate functions are not allowed in the WHERE clause/i, engine: 'sqlite', he: 'אי אפשר להשתמש בפונקציית צבירה ב-WHERE. סינון לפי תוצאת צבירה נעשה ב-HAVING.' },
  { re: /WHERE clause cannot contain aggregates/i, engine: 'duckdb', he: 'אי אפשר להשתמש בפונקציית צבירה ב-WHERE. סינון לפי תוצאת צבירה נעשה ב-HAVING.' },
  { re: /column "([^"]+)" must appear in the GROUP BY clause or must be part of an aggregate function/i, engine: 'duckdb', he: 'העמודה $1 חייבת להופיע ב-GROUP BY, או להיות בתוך פונקציית צבירה כמו SUM או MAX.' },
  { re: /misuse of window function (\S+?)\(\)/i, engine: 'sqlite', he: 'פונקציית חלון כמו $1 אפשר לכתוב רק ב-SELECT או ב-ORDER BY. כדי לסנן לפי התוצאה שלה, עטפו את השאילתה ב-CTE.' },
  { re: /WHERE clause cannot contain window functions/i, engine: 'duckdb', he: 'אי אפשר להשתמש בפונקציית חלון ב-WHERE. השתמשו ב-QUALIFY, או עטפו את השאילתה ב-CTE וסננו מבחוץ.' },

  // ---- Compound queries and subqueries ----
  { re: /SELECTs to the left and right of (\w+(?: \w+)?) do not have the same number of result columns/i, engine: 'sqlite', he: 'ל-$1 צריך אותו מספר עמודות משני הצדדים.' },
  { re: /Set operations can only apply to expressions with the same number of result columns/i, engine: 'duckdb', he: 'ל-UNION, INTERSECT ול-EXCEPT צריך אותו מספר עמודות משני הצדדים.' },
  { re: /sub-select returns (\d+) columns - expected 1/i, engine: 'sqlite', he: 'תת-שאילתה במקום ערך בודד החזירה $1 עמודות. השאירו בה עמודה אחת בלבד.' },
  { re: /Subquery returned more than 1 row|More than one row returned by a subquery/i, engine: 'duckdb', he: 'תת-שאילתה במקום ערך בודד החזירה יותר משורה אחת. הוסיפו סינון או צבירה.' },
  { re: /ORDER BY term does not match any column in the result set/i, engine: 'sqlite', he: 'ה-ORDER BY מתייחס לעמודה שלא מופיעה בתוצאת ה-UNION. השתמשו בשם עמודה מה-SELECT.' },
  { re: /ON clause references tables to its right/i, engine: 'sqlite', he: 'תנאי ה-ON מתייחס לטבלה שמופיעה רק אחריו. סדרו את הטבלאות כך שכל תנאי מתייחס לטבלאות שכבר הופיעו.' },

  // ---- Types and values ----
  { re: /Conversion Error: Could not convert string '([^']*)' to (\w+)/i, engine: 'duckdb', he: 'אי אפשר להמיר את הערך "$1" לסוג $2. נקו את הערך לפני ההמרה, או השתמשו ב-TRY_CAST שמחזיר NULL במקום שגיאה.' },
  { re: /Conversion Error/i, engine: 'duckdb', he: 'ההמרה בין סוגי נתונים נכשלה. השתמשו ב-TRY_CAST כדי לקבל NULL במקום שגיאה.' },
  { re: /datatype mismatch/i, engine: 'sqlite', he: 'סוגי הנתונים לא מתאימים. בדקו שמשווים או כותבים ערכים מאותו סוג.' },
  { re: /Binder Error: No function matches the given name/i, engine: 'duckdb', he: 'הפעולה לא מוגדרת לסוגי הנתונים האלה. נסו CAST לסוג המתאים.' },
  { re: /Out of Range Error|integer overflow/i, he: 'ערך חורג מהטווח של הסוג שלו. נסו להשתמש בסוג גדול יותר, למשל BIGINT או DOUBLE.' },
  { re: /Division by zero|division by zero/i, he: 'חילוק באפס. הגנו עם NULLIF(מחלק, 0) כדי לקבל NULL במקום שגיאה.' },
  { re: /Invalid Input Error: (.*)/i, engine: 'duckdb', he: 'הקלט לא תקין: $1' },

  // ---- Constraints ----
  { re: /UNIQUE constraint failed: (\S+)/i, engine: 'sqlite', he: 'ערך כפול בעמודה שחייבת להיות ייחודית: $1. אסור שיהיו שתי שורות עם אותו מפתח.' },
  { re: /Duplicate key "([^"]+)" violates (?:primary key|unique) constraint/i, engine: 'duckdb', he: 'מפתח כפול: $1. אסור שיהיו שתי שורות עם אותו מפתח.' },
  { re: /NOT NULL constraint failed: (\S+)/i, engine: 'sqlite', he: 'העמודה $1 לא מקבלת NULL.' },
  { re: /NOT NULL constraint failed: (\S+)/i, engine: 'duckdb', he: 'העמודה $1 לא מקבלת NULL.' },

  // ---- Environment ----
  { re: /attempt to write a readonly database/i, engine: 'sqlite', he: 'מסד הנתונים של התרגיל לקריאה בלבד.' },
  { re: /Catalog Error: (.*)/i, engine: 'duckdb', he: 'אובייקט לא קיים או כבר קיים במסד: $1' },
  { re: /Binder Error: (.*)/i, engine: 'duckdb', he: 'המנוע לא הצליח לקשר את השמות בשאילתה: $1' },
  { re: /Parser Error: (.*)/i, engine: 'duckdb', he: 'שגיאת תחביר: $1' },
  { re: /Not implemented Error: (.*)/i, engine: 'duckdb', he: 'הפעולה הזו עדיין לא נתמכת בגרסת הדפדפן של DuckDB: $1' },
];

/** Keywords that exist in Spark SQL / DuckDB but not in SQLite: a syntax error near them means "wrong dialect". */
const SQLITE_MISSING: { re: RegExp; he: string }[] = [
  { re: /\bQUALIFY\b/i, he: 'QUALIFY לא קיים ב-SQLite. אפשר לעטוף את השאילתה ב-CTE ולסנן עם WHERE על פונקציית החלון, או לעבור למנוע DuckDB.' },
  { re: /^\s*MERGE\b/im, he: 'MERGE לא קיים ב-SQLite. כאן משתמשים ב-INSERT ... ON CONFLICT DO UPDATE, או עוברים למנוע DuckDB.' },
  { re: /\b(UN)?PIVOT\s*\(/i, he: 'PIVOT ו-UNPIVOT לא קיימים ב-SQLite. אפשר לבנות את אותה תוצאה עם CASE ו-GROUP BY, או לעבור למנוע DuckDB.' },
  { re: /\bASOF\s+JOIN\b/i, he: 'ASOF JOIN לא קיים ב-SQLite. אפשר להשיג אותו עם תת-שאילתה מתואמת או ROW_NUMBER, או לעבור למנוע DuckDB.' },
];

/**
 * Turn an engine's error into a short Hebrew explanation.
 * Pass the learner's `sql` so a syntax error caused by a dialect gap (QUALIFY, MERGE...) gets the right hint.
 * Falls back to a generic sentence that still shows the original message.
 */
export function translateSqlError(raw: string, engine: SqlEngineKind, sql?: string): string {
  const message = raw.replace(/^Error:\s*/, '').trim();
  if (engine === 'sqlite' && sql && /syntax error/i.test(message)) {
    const gap = SQLITE_MISSING.find((g) => g.re.test(sql));
    if (gap) return gap.he;
  }
  for (const rule of SQL_ERROR_RULES) {
    if (rule.engine && rule.engine !== engine) continue;
    const m = rule.re.exec(message);
    if (!m) continue;
    return rule.he.replace(/\$(\d)/g, (_, n: string) => (m[Number(n)] ?? '').trim());
  }
  return `השאילתה נכשלה: ${message}`;
}
