# תיקי עיצוב לארכיטקט נתונים

שלושים תיקים לתרגול ראיון System Design ושיקול דעת של ארכיטקט ושל ראש נתונים. כל תיק נכתב בעברית, נשען על הפרויקט (ה-ADR והשיעורים) ומופיע גם בזירה כבעיית תכנון (`design-001` עד `design-030`). תיקי ה-AI נמצאים בנפרד ב-`ai/` (`design-801` עד `design-803`).

**איך משתמשים:** קוראים רק את סעיף 1 (השאלה) ואת סעיף 2 (אילוצים), כותבים תכנון משלכם בעשרים עד ארבעים דקות, ורק אז קוראים את תכנון הייחוס ובודקים את עצמכם מול המחוון. אל תעתיקו את התשובה. בראיון אמיתי שואלים הבהרות קודם, ולכן סעיף 3 הוא חלק מהתרגול.

**כנות:** כל המספרים והתרחישים כאן להמחשה בלבד. אין כאן מחירונים או גרסאות של כלים. התכנון הוא הצעה אחת סבירה, לא התשובה היחידה. תכנון אחר עם נימוק טוב מקובל.

## מבנה כל תיק

1. השאלה, 2. אילוצים ונתונים, 3. שאלות הבהרה, 4. תכנון ייחוס, 5. פשרות, 6. מה יכול להשתבש, 7. איך יודעים שזה עובד, 8. מחוון לבדיקה עצמית, 9. English phrases, 10. קישורים לשיעורים, למונחים ול-ADR.

תחקירי תקלות (תיקים 24 עד 28) הפוכים מעט: השאלה מתארת תקלה, והתכנון הוא ציר זמן, שורש ותיקון, בפורמט ללא האשמה.

## ארכיטקטורה ופלטפורמה

| # | תיק | רמה | זמן | בזירה |
|---|---|---|---|---|
| 1 | [פלטפורמת נתונים חדשה לחברת ביטוח](architecture/01-lakehouse-from-scratch.md) | בינוני | 40 דקות | `design-001` |
| 2 | [התאוששות מאסון למערכת תשלומים](architecture/02-multi-region-dr.md) | קשה | 40 דקות | `design-002` |
| 3 | [חשש מנעילה לספק, ופורמטים פתוחים](architecture/03-vendor-lock-in-open-formats.md) | בינוני | 30 דקות | `design-003` |
| 4 | [האם להכניס data mesh לארגון](architecture/04-data-mesh-adoption.md) | קשה | 40 דקות | `design-004` |
| 5 | [הגירה ממחסן SQL Server ו-SSIS ל-lakehouse](architecture/05-warehouse-migration-parallel-run.md) | קשה | 45 דקות | `design-005` |
| 6 | [הגדרה אחת ל"עמלה ששולמה" בכל הדוחות](architecture/06-semantic-layer-one-definition.md) | בינוני | 35 דקות | `design-006` |

## הטענה, CDC ומודל נתונים

| # | תיק | רמה | זמן | בזירה |
|---|---|---|---|---|
| 7 | [CDC ממערכת ניהול הפוליסות](ingestion/07-cdc-from-policy-admin.md) | קשה | 45 דקות | `design-007` |
| 8 | [היררכיית סוכנים עם תיקונים רטרואקטיביים](ingestion/08-scd2-retroactive-corrections.md) | קשה | 40 דקות | `design-008` |
| 9 | [נתונים שמגיעים באיחור, להציג מחדש או להתאים](ingestion/09-late-data-restatement.md) | בינוני | 30 דקות | `design-009` |
| 10 | [מקבצים או סטרימינג למעקב תשלומים](ingestion/10-batch-vs-streaming-payments.md) | בינוני | 35 דקות | `design-010` |
| 11 | [אירועי תשלום בדיוק פעם אחת](ingestion/11-exactly-once-payment-events.md) | קשה | 40 דקות | `design-011` |
| 12 | [מילוי היסטוריה של שלוש שנים בלי לשבש את היומי](ingestion/12-backfill-three-years.md) | בינוני | 35 דקות | `design-012` |
| 13 | [שינויי סכימה ב-12 מקורות עם חוזי נתונים](ingestion/13-schema-evolution-twelve-sources.md) | בינוני | 35 דקות | `design-013` |

## ממשל, אבטחה ואיכות

| # | תיק | רמה | זמן | בזירה |
|---|---|---|---|---|
| 14 | [הזכות להישכח ב-lakehouse](governance/14-gdpr-erasure-lakehouse.md) | קשה | 45 דקות | `design-014` |
| 15 | [הרשאות לפי סוכנות ואזור](governance/15-row-level-access-regions.md) | בינוני | 35 דקות | `design-015` |
| 16 | [תוכנית איכות נתונים עם שער, בידוד וספים](governance/16-data-quality-program.md) | בינוני | 35 דקות | `design-016` |
| 17 | [קטלוג נתונים ו-lineage, איך מטמיעים](governance/17-catalog-lineage-rollout.md) | בינוני | 30 דקות | `design-017` |
| 18 | [מידע אישי בין סביבות, מסכה, טוקניזציה והצפנה](governance/18-pii-environments-tokenization.md) | בינוני | 35 דקות | `design-018` |
| 19 | [לשחזר עמלה ששולמה לפי מה שהיה ידוע אז](governance/19-audit-reproducibility.md) | קשה | 40 דקות | `design-019` |

## עלות ותפעול

| # | תיק | רמה | זמן | בזירה |
|---|---|---|---|---|
| 20 | [חשבון הענן הוכפל, איך מוצאים ומה עושים](cost-ops/20-cloud-bill-doubled.md) | בינוני | 35 דקות | `design-020` |
| 21 | [צירוף איטי בגלל סוכן אחד עם 40 אחוז מהשורות](cost-ops/21-skewed-join-at-scale.md) | קשה | 35 דקות | `design-021` |
| 22 | [חלוקה, קבצים קטנים ו-clustering לטבלת עובדות](cost-ops/22-table-layout-small-files.md) | בינוני | 30 דקות | `design-022` |
| 23 | [פלטפורמה משותפת, חיוב פנימי וקצבאות](cost-ops/23-platform-showback-multitenant.md) | בינוני | 35 דקות | `design-023` |

## תחקירי תקלות

| # | תיק | רמה | זמן | בזירה |
|---|---|---|---|---|
| 24 | [תחקיר, תשלומים כפולים אחרי ניסיון חוזר](incidents/24-postmortem-duplicate-payments.md) | קשה | 40 דקות | `design-024` |
| 25 | [תחקיר, עמודה נעלמה והדוח עדיין ירוק](incidents/25-postmortem-silent-schema-drift.md) | בינוני | 35 דקות | `design-025` |
| 26 | [תחקיר, ה-CI ירוק והפריסה לענן נכשלת](incidents/26-postmortem-numpy-upgrade.md) | בינוני | 30 דקות | `design-026` |
| 27 | [תחקיר, הסכום בדוח גדול מהסכום במערכת המקור](incidents/27-postmortem-join-fanout-total.md) | בינוני | 30 דקות | `design-027` |
| 28 | [תחקיר, הצינור ירוק והנתונים ישנים](incidents/28-postmortem-green-but-stale.md) | קשה | 35 דקות | `design-028` |

## החלטות וארגון

| # | תיק | רמה | זמן | בזירה |
|---|---|---|---|---|
| 29 | [בנייה או קנייה, כלי הטענה מוכן או קוד משלנו](decisions/29-build-vs-buy-ingestion.md) | בינוני | 35 דקות | `design-029` |
| 30 | [מודל הפעלה לצוות נתונים, מרכזי או מבוזר](decisions/30-data-team-operating-model.md) | קשה | 40 דקות | `design-030` |

## הוספת תיק חדש

1. קובץ `course/design_cases/<קטגוריה>/NN-<שם>.md` באותו מבנה.
2. קובץ `course/problems/design/design-NNN.yaml` (סכימה: `course/schema/problem.schema.json`), עם `rubric` של שלושה פריטים לפחות, `topics` שהם מונחים קיימים ו-`lessons` שהם שיעורים קיימים.
3. `python -m tools.course_ci validate`.
