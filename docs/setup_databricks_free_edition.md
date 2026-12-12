# מדריך הקמה: הרצת הפרויקט על Databricks Free Edition

המדריך הזה לוקח את הפרויקט מ"רץ על הלפטופ" ל"רץ בענן", בחינם וללא כרטיס אשראי.
זמן משוער: 20 דקות.

## מה נקבל בסוף

- שלוש סכמות ב-Unity Catalog (שכבת הממשל של Databricks): `commissions_bronze`, `commissions_silver`, `commissions_gold`.
- Volume (תיקיית קבצים מנוהלת בתוך Unity Catalog) בשם `landing`, שאליו נוחתים קבצי ה-CSV.
- שני Jobs (משימות מתוזמנות): `seed_landing_data` שמייצר נתונים, ו-`commissions_pipeline` שמריץ Bronze → Silver → Gold → DQ gate.
- כל זה נפרס אוטומטית מ-GitHub בכל מיזוג ל-main. זה CD.

## שלב 1: פתיחת חשבון

1. נכנסים ל-https://www.databricks.com/learn/free-edition ולוחצים Sign up.
2. נרשמים עם Google או עם מייל. לא צריך כרטיס אשראי.
3. בסוף נפתח Workspace. מעתיקים את הכתובת שבשורת הדפדפן עד `.com`, למשל
   `https://dbc-a1b2c3d4-e5f6.cloud.databricks.com`. זה ה-**Host**.

## שלב 2: יצירת טוקן (Personal Access Token)

טוקן הוא "סיסמה למכונות": GitHub ישתמש בו כדי לפרוס בשמך.

1. ב-Workspace: לוחצים על האייקון שלך למעלה מימין, ואז **Settings → Developer → Access tokens → Manage → Generate new token**.
2. Comment: `github-cd`. Lifetime: 90 יום.
3. מעתיקים את הטוקן (מתחיל ב-`dapi`). **הוא מוצג פעם אחת בלבד, ואסור להדביק אותו בצ'אט או בקוד.**

## שלב 3: שמירת הסודות ב-GitHub

1. נכנסים ל-https://github.com/adiredri/insurance-agent-commissions/settings/environments
2. **New environment**, ושם הסביבה: `dev`.
3. תחת **Environment secrets → Add secret** מוסיפים שני סודות:
   - `DATABRICKS_HOST_DEV`: ה-Host משלב 1
   - `DATABRICKS_TOKEN_DEV`: הטוקן משלב 2

## שלב 4: פריסה והרצה ראשונה

1. נכנסים ל-https://github.com/adiredri/insurance-agent-commissions/actions/workflows/cd-databricks.yml
2. **Run workflow**, מסמנים את `seed_data` ואת `run_pipeline`, ולוחצים Run.
3. ההרצה הראשונה לוקחת כ-10 עד 15 דקות. היא בונה את ה-wheel (חבילת Python של הקוד שלנו), יוצרת את הסכמות, ה-Volume וה-Jobs, מייצרת נתונים ומריצה את ה-pipeline.

## שלב 5: מה לבדוק ב-Workspace

- **Jobs & Pipelines**: שני Jobs שמתחילים ב-`[dev <שם המשתמש>]`. כך נראה development mode: כל מפתח מקבל עותק משלו.
- **Catalog → workspace**: הסכמות `dev_<user>_commissions_*`. אפשר להיכנס לטבלה, לראות דוגמאות ולפתוח את לשונית **Lineage**, שמראה מאיפה כל טבלה הגיעה.
- **SQL Editor**: הריצו
  ```sql
  SELECT reconciliation_status, count(*)
  FROM workspace.dev_<user>_commissions_gold.reconciliation_report
  GROUP BY ALL;
  ```

## שלב 6: הגרסה ההצהרתית (Lakeflow Declarative Pipelines)

אותו תהליך בנוי גם כ-pipeline הצהרתי. בגרסה הזו מגדירים *מה* כל טבלה צריכה להכיל, ו-Databricks מחליט *איך* להריץ.

1. ב-Workspace: **Jobs & Pipelines → `[dev ...] commissions_ldp` → Start**.
2. אפשר גם מהטרמינל: `databricks bundle run -t dev commissions_ldp`.
3. בגרף שנפתח רואים את כל הטבלאות ואת התלויות ביניהן. לחיצה על טבלה מראה כמה שורות עברו וכמה נפלו בכל expectation (בדיקת איכות מוצהרת).
4. הטבלאות נכתבות לסכמה `commissions_ldp`, כך שאפשר להשוות אותן לתוצאות של ה-Job. ההשוואה המלאה נמצאת ב-[ADR 0009](adr/0009-jobs-vs-lakeflow-declarative-pipelines.md).

## שלב 7: Dashboard וניטור

השאילתות מוכנות בתיקייה [`sql/dashboard`](../sql/dashboard). כל קובץ מתאים לעמוד אחד בדשבורד.

1. **SQL Editor**: פותחים כל קובץ, מחליפים את `${catalog}` בשם הקטלוג והסכמה שלכם (למשל `workspace`, עם הקידומת `dev_<user>_` בסביבת dev) ומריצים.
2. **Dashboards → Create dashboard**: בלשונית **Data** מוסיפים כל שאילתה כ-dataset, ובלשונית **Canvas** מוסיפים ויזואליזציות:
   - `01_payroll_overview`: גרף קווי של `net_commission` לפי `pay_period`, וכרטיסי מספר (counters) לחודש האחרון.
   - `02_reconciliation`: עמודות מוערמות (stacked bars) לפי `reconciliation_status`, וטבלת drill-down.
   - `03_risk_and_late_data`: טבלת סוכני סיכון, ועמודות של סכומי late adjustments.
   - `04_pipeline_health`: טבלה עם צבע לפי `status`. זה עמוד ה-on-call.
3. בגלל שהדשבורד קורא מהסכמה `commissions_serving`, מי שאינו בקבוצה `pii_readers` יראה שמות מוסכים (masked). כך רואים את ה-governance בפעולה.
4. **עלויות**: [`sql/monitoring/cost_per_run.sql`](../sql/monitoring/cost_per_run.sql) מחשב DBUs ועלות לכל הרצה מתוך system tables. ב-Free Edition ייתכן שאין גישה לטבלאות האלה, אבל בראיון כדאי להכיר את השאילתה.

**Alert מומלץ:** ב-SQL Editor שומרים את השאילתה
`SELECT count(*) FROM ...commissions_gold.pipeline_health WHERE status IN ('FAILING','STALE')`
ומגדירים עליה Alert כשהתוצאה גדולה מ-0.

## תקלות נפוצות

| תסמין | סיבה | פתרון |
|---|---|---|
| `deploy-dev` עובר ירוק אבל לא קורה כלום | הסודות לא מוגדרים או לא בסביבה `dev` | חזרה לשלב 3 |
| `401 Unauthorized` | הטוקן פג או הועתק חלקית | ליצור טוקן חדש |
| `Catalog 'workspace' does not exist` | ה-Workspace לא בגרסת Free Edition | להגדיר `--var catalog=<שם>` |
| bronze נכשל עם `PATH_NOT_FOUND` | לא הורץ seed | להריץ שוב עם `seed_data` |

## למה טוקן ולא OIDC?

ב-Terraform של Azure אנחנו משתמשים ב-OIDC: GitHub מוכיח את זהותו מול הענן בלי שום סיסמה שמורה.
ל-Databricks Free Edition בחרנו טוקן אישי, כי זו סביבת למידה של משתמש יחיד והגדרת service principal עם federation היא צעד נוסף. ראו [ADR 0005](adr/0005-databricks-ci-auth.md). ב-prod הפריסה רצה כ-service principal.
