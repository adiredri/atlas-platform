# הכנה לראיונות: מ-Data Engineer ועד Head of Data

המסמך מבוסס כולו על הפרויקט הזה. כל תשובה מפנה לקוד או ל-ADR שאפשר לפתוח בראיון.
המונחים מופיעים באנגלית כמו שמשתמשים בהם בראיון, עם הסבר בעברית.

---

## 1. הצגת הפרויקט בשתי דקות

> "I built a lakehouse for insurance agent commissions: four source systems, a medallion
> pipeline on Spark and Delta, deployed to Databricks serverless with Asset Bundles and Unity
> Catalog. The interesting part is the money: commissions, chargebacks and late data have to
> reconcile with what finance actually paid. So I designed for idempotent incremental loads,
> data contracts that drive both typing and PII masking, quality gates that stop payroll on a
> spike, and a reconciliation mart that separates real breaks from explained late arrivals.
> Every trade-off is an ADR, and every edge case has a test."

בעברית, למה זה חזק: הפרויקט לא מסתפק ב"העברתי נתונים מ-A ל-B". הוא מראה שאתה חושב על **נכונות כספית**, על **מקרי קצה** ועל **החלטות עם מחיר**, וזה ההבדל בין ג'וניור לסניור.

---

## 2. שאלות Data Engineer

**ש: מה זה Medallion ולמה לא לעבור ישר מהמקור לטבלאות הסופיות?**
Bronze שומר את המקור כמו שהוא (במקרה שלנו הכול כ-string), כך שאפשר לבנות מחדש את Silver בלי למשוך שוב מהמקור. ב-Silver מנקים, מקלידים טיפוסים ובודקים איכות. Gold מכיל לוגיקה עסקית בלבד. → [ADR 0001](adr/0001-medallion-architecture-on-delta.md)

**ש: מה זה idempotent ואיך השגת את זה?**
Idempotent פירושו שהרצה חוזרת נותנת אותה תוצאה בלי כפילויות. השתמשנו בשלושה מנגנונים: manifest של קבצים ב-Bronze (קובץ לא נטען פעמיים), watermark ב-Silver (קוראים רק שורות חדשות), ו-MERGE לפי מפתח עם תנאי "רק אם חדש יותר". יש בדיקה שמריצה את כל ה-pipeline פעמיים ומוודאת שלא השתנה כלום. → `test_rerunning_the_whole_pipeline_is_idempotent`

**ש: מה ההבדל בין SCD1 ל-SCD2?**
SCD1 דורס את הערך הקודם, כמו סטטוס פוליסה ב-`dim_policy`. SCD2 שומר היסטוריה עם תאריכי תוקף, כמו דרגת סוכן ב-`dim_agent`. כך אפשר לחשב עמלה לפי הדרגה שהייתה *ביום העסקה*.

**ש: מה זה late-arriving data ואיך טיפלת בזה?**
אלה שורות שמגיעות אחרי שהתקופה שלהן כבר שולמה. לא משייכים אותן לחודש שבו הגיעו, וגם לא משכתבים את העבר. שומרים את התקופה האמיתית, מתעדים `landed_month`, ומייצרים `late_adjustments` לתשלום בתקופה הבאה. בדוח ההתאמה הפער הזה מסומן `LATE_ARRIVAL` ולא `BREAK`. → [ADR 0008](adr/0008-late-arriving-data.md)

**ש: Schema drift: מה קורה כשהמקור מוסיף או מוחק עמודה?**
עמודה חדשה נכנסת ל-Bronze דרך `mergeSchema`, ו-Silver רושם עליה warning. עמודה חובה שחסרה עוצרת את הריצה. יש גם מלכודת פחות מוכרת: Spark קורא כמה קבצי CSV לפי *מיקום* העמודות. לכן קובץ עם סדר עמודות אחר היה מזיז ערכים לעמודות הלא נכונות בשקט. פתרנו את זה עם קיבוץ קבצים לפי header ו-`unionByName`. → `bronze_ingest.py`

**ש: איך בודקים קוד Spark?**
עם pytest מול Spark מקומי ו-fixtures קטנים שנכתבים ביד. בפרויקט יש בדיקה לכל מקרה קצה, וה-CI נכשל אם הכיסוי יורד מתחת ל-80%. Unity Catalog מודמה מקומית דרך `spark_catalog`.

**ש: Partitioning: לפי מה ולמה?**
העובדות מחולקות לפי `pay_period`, כי רוב השאילתות מסננות לפי חודש. אזהרה: partition על עמודה עם יותר מדי ערכים יוצר הרבה קבצים קטנים. בטבלאות חדשות ב-Databricks עדיף לשקול Liquid Clustering.

---

## 3. שאלות Senior / Architect

**ש: למה לכתוב manifest בעצמך כשיש Auto Loader?**
כדי שכל מנגנון יהיה גלוי וניתן לבדיקה מקומית ב-CI. ב-production בקנה מידה גדול הייתי עובר ל-Auto Loader עם file notification mode, וזה בדיוק מה שה-pipeline ההצהרתי עושה. → [ADR 0006](adr/0006-incremental-ingestion-and-idempotency.md)

**ש: Jobs מול Lakeflow Declarative Pipelines (DLT)?**
ראו את הטבלה ב-[ADR 0009](adr/0009-jobs-vs-lakeflow-declarative-pipelines.md). בקצרה: LDP מהיר לפיתוח ומגיע עם CDC ו-expectations מובנים, אבל רץ רק ב-Databricks. Job נייד וקל לבדיקה. אצלנו שניהם חולקים את הלוגיקה העסקית, כדי שלא יתפצלו.

**ש: מה זה data contract ולמה זה חשוב?**
חוזה כתוב בין מי שמייצר את הנתונים למי שצורך אותם: עמודות, טיפוסים, מפתח, בעלים, SLA ו-PII. אצלנו החוזה הוא קוד. הוא מגדיר את ההמרה ל-Silver, את זיהוי ה-drift ואת המיסוך, ו-CI נכשל אם המקור לא עומד בו. → [ADR 0007](adr/0007-string-bronze-and-data-contracts.md)

**ש: איך מגינים על PII?**
Views מאובטחים שנוצרים אוטומטית מה-contracts, ומי שלא בקבוצה `pii_readers` רואה ערכים מוסכים. גם PII נגזר מכוסה, למשל `agent_name` ב-Gold. Row-level security לפי סוכנות מנוהל דרך טבלת מיפוי, כך שמתן גישה הוא INSERT ולא שינוי קוד. למה views ולא masks על הטבלה? כי masks ברמת הטבלה מגבילים MERGE ו-time travel, ששניהם קריטיים ל-pipeline. → [ADR 0010](adr/0010-governance-serving-views.md)

**ש: הנתונים גדלים פי 1000. מה נשבר קודם?**
תשובה כנה שמראה הבנה:
1. כל בדיקת DQ מריצה `count()` נפרד. צריך לאחד את כל הבדיקות למעבר אגרגציה אחד.
2. `scd2_merge` עושה `collect()` למפתחות שהשתנו. צריך להפוך את זה ל-MERGE אחד עם staging.
3. ה-manifest הוא טבלה אחת שנקראת ב-driver. מעבר ל-Auto Loader פותר את זה.
4. Gold מחושב מחדש במלואו. צריך לעבור לעדכון אינקרמנטלי לפי `pay_period` שהשתנו.
5. כדאי להחליף partitioning ב-Liquid Clustering, ולתזמן OPTIMIZE ו-VACUUM.

**ש: Disaster recovery: הרצה רעה הרסה את Silver. מה עושים?**
יש שלוש שכבות הגנה: Delta time travel (`RESTORE TABLE ... TO VERSION AS OF`), בנייה מחדש מ-Bronze עם `--full-refresh`, ובמקרה הגרוע טעינה מחדש של קבצי landing עם `--reprocess`. כל אחת מהן נבדקה.

**ש: CI/CD לנתונים: מה שונה מקוד רגיל?**
מעבר לבדיקות קוד יש גם בדיקות על נתונים: הרצת smoke מקצה לקצה על dataset סינתטי ו-DQ gate. בנוסף הפריסה מופרדת לסביבות עם development mode, כך שכל מפתח מקבל סכמות משלו, ו-prod נפרס רק מ-tag עם אישור ידני. → [ADR 0005](adr/0005-databricks-ci-auth.md)

---

## 4. שאלות Head of Data

**ש: איך תבנה צוות דאטה לארגון כזה?**
הייתי מתחיל ב-platform קטן (2-3 מהנדסים) שמספק תשתית משותפת: ingestion, CI/CD, governance ו-observability. סביבו צוותי domain שמחזיקים data products: עמלות, פוליסות, כספים. לכל data product יש בעלים, חוזה ו-SLA. בפרויקט הזה ה-contracts וה-`pipeline_health` הם הזרע של המודל הזה.

**ש: Build vs Buy?**
קונים את מה שאינו יתרון תחרותי: ingestion מ-SaaS, orchestration, catalog. בונים את מה שהוא ליבה: לוגיקת עמלות והתאמה כספית. ה-ADR על DQ הוא דוגמה: התחלנו עם framework קטן שכתבנו בעצמנו, עם תנאי ברור למתי לעבור לכלי מוכן.

**ש: איך מודדים צוות דאטה?**
- **אמינות**: אחוז הריצות שעמדו ב-SLA, וכמה incidents הגיעו לצרכנים לפני שאנחנו גילינו אותם.
- **איכות**: מספר פערי התאמה לא מוסברים לתקופה.
- **עלות**: עלות לכל הרצה ועלות ל-GB, עם tags לכל domain. → `sql/monitoring/cost_per_run.sql`
- **ערך**: החלטות עסקיות שנשענו על הנתונים, למשל איתור סוכנים בסיכון chargeback.

**ש: ספר על incident ואיך טיפלת בו.**
השתמש בסיפור ה-LEFT JOIN (בסעיף 5). מבנה התשובה: מה קרה, ההשפעה הכספית, איך גילינו, מה תוקן, ומה שינינו בתהליך כדי שזה לא יחזור. בפרויקט שלנו התוספת לתהליך היא בדיקת regression ייעודית.

**ש: FinOps: איך שולטים בעלויות?**
Tags חובה על כל job, דשבורד עלות לפי domain, serverless עם triggered pipelines במקום clusters שרצים תמיד, ו-review רבעוני ל-jobs יקרים מול הערך שלהם.

**ש: Governance בלי להאט את כולם?**
Governance as code: המיסוך נוצר אוטומטית מה-contract. מהנדס שמוסיף עמודה מסמן `pii: email` וזה כל מה שנדרש ממנו. מה שאוטומטי נאכף, ומה שידני נשכח.

---

## 5. סיפורים מהפרויקט (בפורמט STAR)

STAR = Situation, Task, Action, Result (מצב, משימה, פעולה, תוצאה).

**1. הבאג הכספי: LEFT JOIN**
- **S:** דוח ההתאמה הראה 32 פערים.
- **T:** להבין אם אלה פערים אמיתיים.
- **A:** גיליתי ש-16 מהם נבעו מ-LEFT JOIN שהעלים חיובים חוזרים בחודשים שבהם לסוכן לא היו מכירות. המשמעות: הצגנו לסוכנים יותר כסף ממה שמגיע להם. החלפתי ל-FULL OUTER JOIN והוספתי בדיקת regression.
- **R:** מספר הפערים ירד ל-18. אחר כך, טיפול ב-late data הסביר חלק נוסף מהם.

**2. בדיקת איכות שאף פעם לא נכשלה**
הבדיקה רצה אחרי הסינון, ולכן תמיד עברה. מקור שהיה מתקלקל ב-30% מהשורות היה נכנס להסגר בשקט, ו-payroll היה רץ על חלק מהנתונים. תיקנתי את זה עם סף סבילות של 2%, שנגזר משיעור השגיאות הנצפה ועם מרווח לרעש סטטיסטי. → [ADR 0003](adr/0003-quarantine-with-failure-tolerance.md)

**3. CI שנכשל "סתם"**
כל הבדיקות נכשלו פעם אחת. לא הסתפקתי ב"flaky". מצאתי את סיבת השורש: Spark הוריד את ה-jars של Delta מ-Maven בזמן ריצה, ו-Maven לא היה זמין. הפתרון הוא cache ל-jars, כדי שה-CI לא יהיה תלוי בשירות חיצוני.

---

## 6. מגבלות ידועות (להגיד אותן לפני שהמראיין שואל)

- הנתונים סינתטיים. המחולל מדמה בעיות אמיתיות, אבל הוא לא מקור אמיתי.
- הפריסה ל-Databricks נבדקה מבחינת config, ופריסה חיה תלויה בחשבון Free Edition.
- טבלאות Gold מחושבות מחדש במלואן בכל הרצה (ראו סעיף 3, "פי 1000").
- מהנדסים עדיין רואים PII גולמי ב-Bronze. הצעד הבא הוא tokenization כבר בכניסה ל-Bronze.

---

## 7. מילון מונחים

| מונח | הסבר |
|---|---|
| Lakehouse | שילוב של data lake (קבצים זולים) עם יכולות של data warehouse (טבלאות, טרנזקציות) |
| Delta Lake | פורמט טבלאות על קבצי Parquet, עם ACID, time travel ו-MERGE |
| Unity Catalog | שכבת הממשל של Databricks: קטלוג, הרשאות, lineage ו-tags |
| Idempotent | הרצה חוזרת נותנת אותה תוצאה |
| Watermark | "סימן מים": הנקודה האחרונה שעובדה, וממנה ממשיכים בהרצה הבאה |
| MERGE / Upsert | עדכון אם השורה קיימת, הכנסה אם לא |
| SCD1 / SCD2 | דריסה של ערך קודם / שמירת היסטוריה עם תאריכי תוקף |
| CDC | Change Data Capture: עיבוד שינויים במקום טעינה מלאה |
| Schema drift | שינוי במבנה הנתונים שמגיעים מהמקור |
| Late-arriving data | נתונים שמגיעים אחרי שהתקופה שלהם נסגרה |
| Data contract | הסכם כתוב ואכיף על מבנה הנתונים, הבעלים וה-SLA |
| SLA | התחייבות לרמת שירות, למשל "נתונים עדכניים עד 24 שעות" |
| PII | מידע אישי מזהה |
| Masking | הסתרת חלק מערך רגיש, למשל `d****` |
| Row-level security | סינון שורות לפי מי ששואל |
| Serverless | מחשוב שהספק מנהל, בלי להגדיר שרתים |
| Asset Bundle | הגדרת משאבי Databricks כקוד ב-YAML |
| ADR | מסמך החלטה ארכיטקטונית: הקשר, חלופות, החלטה ומחיר |
| FinOps | ניהול עלויות ענן כתחום מקצועי |
| Data product | נתונים שמנוהלים כמוצר, עם בעלים, חוזה ו-SLA |
