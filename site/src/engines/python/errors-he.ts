/**
 * Hebrew explanations for Python errors. Input is the full traceback text that
 * Pyodide puts in the error message; the last line is `ExceptionType: message`.
 */

interface Rule {
  type: RegExp;
  he: (message: string, m: RegExpExecArray | null) => string;
  /** Optional pattern on the message, captured into `m`. */
  msg?: RegExp;
}

const RULES: Rule[] = [
  { type: /^IndentationError$/, he: () => 'שגיאת הזחה: השורות בתוך בלוק (אחרי נקודתיים) צריכות להיות מוזחות באותו מספר רווחים.' },
  { type: /^TabError$/, he: () => 'ערבוב של טאבים ורווחים בהזחה. השתמשו ברווחים בלבד.' },
  {
    type: /^SyntaxError$/,
    msg: /'(\(|\[|\{)' was never closed/,
    he: (_m, m) => `סוגר ${m?.[1] ?? ''} נפתח ולא נסגר. בדקו שלכל סוגר פותח יש סוגר סוגר.`,
  },
  { type: /^SyntaxError$/, msg: /expected ':'/, he: () => 'חסרות נקודתיים (:) בסוף השורה של if, for, def או while.' },
  { type: /^SyntaxError$/, msg: /unterminated string literal/, he: () => 'מחרוזת לא נסגרה. בדקו שלכל מרכאה פותחת יש מרכאה סוגרת.' },
  { type: /^SyntaxError$/, msg: /invalid syntax\. Perhaps you forgot a comma/, he: () => 'כנראה חסר פסיק בין שני ערכים ברשימה, במילון או בארגומנטים.' },
  { type: /^SyntaxError$/, he: (msg) => `שגיאת תחביר: ${msg}. בדקו את השורה שמסומנת ואת השורה שלפניה.` },
  {
    type: /^NameError$/,
    msg: /name '([^']+)' is not defined/,
    he: (_m, m) => `המשתנה או הפונקציה "${m?.[1] ?? ''}" לא הוגדרו. בדקו איות, ושהגדרתם אותם לפני השימוש (או שיש import).`,
  },
  {
    type: /^UnboundLocalError$/,
    msg: /'([^']+)'/,
    he: (_m, m) => `המשתנה "${m?.[1] ?? ''}" משמש בתוך פונקציה לפני שקיבל ערך. ייתכן שהשמה בהמשך הפונקציה הופכת אותו למקומי.`,
  },
  {
    type: /^ModuleNotFoundError$/,
    msg: /No module named '([^']+)'/,
    he: (_m, m) => `המודול "${m?.[1] ?? ''}" לא זמין בדפדפן. כאן עובדות הספרייה הסטנדרטית, numpy ו-pandas.`,
  },
  { type: /^ImportError$/, he: (msg) => `ה-import נכשל: ${msg}` },
  {
    type: /^TypeError$/,
    msg: /unsupported operand type\(s\) for ([^:]+): '(\w+)' and '(\w+)'/,
    he: (_m, m) => `אי אפשר לבצע ${m?.[1] ?? ''} בין ${m?.[2] ?? ''} ל-${m?.[3] ?? ''}. בדקו את סוגי הנתונים, ואולי צריך המרה עם int() או str().`,
  },
  {
    type: /^TypeError$/,
    msg: /can only concatenate str \(not "(\w+)"\) to str/,
    he: (_m, m) => `אי אפשר לחבר מחרוזת עם ${m?.[1] ?? ''}. המירו עם str(), או השתמשו ב-f-string.`,
  },
  {
    type: /^TypeError$/,
    msg: /'(\w+)' object is not callable/,
    he: (_m, m) => `ניסיתם להפעיל (עם סוגריים) ערך מסוג ${m?.[1] ?? ''}. ייתכן ששם משתנה דרס שם של פונקציה.`,
  },
  {
    type: /^TypeError$/,
    msg: /'(\w+)' object is not subscriptable/,
    he: (_m, m) => `ערך מסוג ${m?.[1] ?? ''} לא תומך בסוגריים מרובעים. בדקו שהמשתנה הוא רשימה, מילון או טבלה.`,
  },
  {
    type: /^TypeError$/,
    msg: /(\w+)\(\) takes (\d+) positional arguments? but (\d+) (?:was|were) given/,
    he: (_m, m) => `הפונקציה ${m?.[1] ?? ''} מקבלת ${m?.[2] ?? ''} ארגומנטים, והעברתם ${m?.[3] ?? ''}.`,
  },
  {
    type: /^TypeError$/,
    msg: /missing (\d+) required positional argument/,
    he: (_m, m) => `חסרים ${m?.[1] ?? ''} ארגומנטים חובה בקריאה לפונקציה.`,
  },
  { type: /^TypeError$/, he: (msg) => `סוג נתונים לא מתאים: ${msg}` },
  {
    type: /^ValueError$/,
    msg: /invalid literal for int\(\) with base 10: (.*)/,
    he: (_m, m) => `אי אפשר להפוך ${m?.[1] ?? ''} למספר שלם. הערך צריך להכיל ספרות בלבד.`,
  },
  {
    type: /^ValueError$/,
    msg: /could not convert string to float: (.*)/,
    he: (_m, m) => `אי אפשר להפוך ${m?.[1] ?? ''} למספר עשרוני.`,
  },
  {
    type: /^ValueError$/,
    msg: /not enough values to unpack \(expected (\d+), got (\d+)\)/,
    he: (_m, m) => `ציפינו ל-${m?.[1] ?? ''} ערכים בפירוק, אבל יש ${m?.[2] ?? ''}.`,
  },
  { type: /^ValueError$/, he: (msg) => `ערך לא תקין: ${msg}` },
  {
    type: /^KeyError$/,
    he: (msg) => `המפתח ${msg} לא קיים במילון או בטבלה. בדקו איות ואותיות גדולות וקטנות, ואת רשימת המפתחות.`,
  },
  { type: /^IndexError$/, he: () => 'אינדקס מחוץ לטווח: ניסיתם לקרוא איבר שאין ברשימה. הרשימה מתחילה מ-0 ונגמרת ב-len(x) - 1.' },
  {
    type: /^AttributeError$/,
    msg: /'(\w+)' object has no attribute '([^']+)'/,
    he: (_m, m) => `לערך מסוג ${m?.[1] ?? ''} אין מאפיין או מתודה בשם ${m?.[2] ?? ''}. בדקו איות, או את סוג הערך שהגיע לכאן.`,
  },
  { type: /^ZeroDivisionError$/, he: () => 'חילוק באפס. בדקו את המחלק לפני החילוק.' },
  { type: /^RecursionError$/, he: () => 'הרקורסיה עמוקה מדי: כנראה חסר תנאי עצירה.' },
  { type: /^AssertionError$/, he: (msg) => `ה-assert נכשל${msg ? `: ${msg}` : ''}. הערך שקיבלתם שונה ממה שהבדיקה מצפה לו.` },
  { type: /^FileNotFoundError$/, he: (msg) => `הקובץ לא נמצא: ${msg}. בתרגיל הזה הקבצים שזמינים הם רק אלה שמופיעים בתיאור.` },
  { type: /^StopIteration$/, he: () => 'האיטרטור נגמר: ביקשתם איבר נוסף אבל אין יותר.' },
  { type: /^MemoryError$/, he: () => 'נגמר הזיכרון בדפדפן. נסו לעבוד על פחות נתונים.' },
  { type: /^UnicodeDecodeError$/, he: () => 'שגיאת פענוח טקסט: הקובץ לא בקידוד UTF-8. נסו לציין encoding אחר.' },
  { type: /^NotImplementedError$/, he: () => 'הפונקציה עדיין לא מומשה (יש בה raise NotImplementedError).' },
];

/** Pull the failing line number out of a traceback that points at the learner's code. */
export function failingLine(raw: string): number | null {
  const all = [...raw.matchAll(/File "<exec>", line (\d+)/g)];
  const last = all[all.length - 1];
  return last ? Number(last[1]) : null;
}

export function translatePythonError(raw: string): string {
  const lines = raw.trim().split('\n');
  const last = lines[lines.length - 1] ?? raw;
  const m = /^([A-Za-z_][\w.]*?)(?::\s*(.*))?$/.exec(last.trim());
  const type = (m?.[1] ?? 'Error').split('.').pop() ?? 'Error';
  const message = m?.[2] ?? '';
  const lineNo = failingLine(raw);
  const where = lineNo ? ` (בשורה ${lineNo})` : '';
  for (const rule of RULES) {
    if (!rule.type.test(type)) continue;
    const mm = rule.msg ? rule.msg.exec(message) : null;
    if (rule.msg && !mm) continue;
    return `${rule.he(message, mm)}${where}`;
  }
  return `שגיאה מסוג ${type}${message ? `: ${message}` : ''}${where}`;
}
