# תרגילי תקלה: שוברים בכוונה ומאבחנים

מהנדס נתונים נמדד לא רק על צינור שרץ, אלא על מה שהוא עושה כשהוא נופל. כאן שוברים את הפלטפורמה בכוונה, על המחשב שלך, בלי לגעת ב-Databricks ובלי עלות. בכל תרגיל: **שוברים, מנחשים מה יקרה, מריצים, מאבחנים, מתקנים**.

תרגילים 1 עד 5 הורצו ב-22.12.2026, והתוצאות כאן הן מה שהתקבל.

## הכנה (פעם אחת)

עובדים בתוך ה-Docker של הפרויקט (ראו README), או ב-Linux/macOS עם Java ו-Python 3.11:

```bash
export PYTHONPATH=src
D=2026-12-14
m() { python -m commissions_pipeline.$@; }
rm -rf data/raw/* data/bronze/* data/silver/* data/gold/* data/payment_gateway data/crm_cdc data/fx_vendor data/_checkpoints
m ingestion.generate_synthetic_data --num-agents 50 --num-policies 1000 --seed 1 --output-dir data/raw
```

## 1. מקור קריטי לא מסר

```bash
m sources.simulator --landing-dir data --run-date $D --no-chaos --skip policy_admin
m orchestration.check_sources --landing-dir data --run-date $D
```

**מה קורה:** `policy_admin: MISSING_CRITICAL`, והפקודה יוצאת עם קוד 1. **Exit code** (קוד יציאה) שונה מ-0 הוא הדרך שבה תוכנה אומרת "נכשלתי", וכך ה-Job ב-Databricks יודע לעצור את מה שאחריה.

**אבחון:** ההודעה אומרת איזה מקור ובאיזה תאריך. **תיקון:** מריצים את הסימולטור שוב בלי `--skip`.

**שאלת ראיון:** למה לא להמשיך עם מה שיש? כי מספר עמלות חלקי נראה תקין, וזה מסוכן יותר מריצה שנעצרה.

## 2. מסירה חצי כתובה

```bash
m sources.simulator --landing-dir data --run-date $D --no-chaos
rm data/payment_gateway/date=$D/_SUCCESS
m orchestration.check_sources --landing-dir data --run-date $D
```

**מה קורה:** `payment_gateway: MISSING_CRITICAL` למרות שהקובץ קיים. בלי **marker** (קובץ סימון `_SUCCESS` שנכתב אחרון) המסירה נחשבת "עדיין נכתבת".

**תיקון:** `touch data/payment_gateway/date=$D/_SUCCESS`.

## 3. להריץ פעמיים (idempotency)

```bash
m ingestion.stream_ingest --landing-dir data --out-dir data/bronze
m ingestion.stream_ingest --landing-dir data --out-dir data/bronze
```

**מה קורה:** בפעם השנייה `0 new rows`. **Idempotent** (אידמפוטנטי): הרצה חוזרת לא משנה את התוצאה. ה-**checkpoint** (נקודת שמירה) זוכר אילו קבצים כבר נקלטו.

ממשיכים עד Silver, כדי שיהיה מה לשבור:

```bash
m ingestion.fx_rates --landing-dir data --out-dir data/bronze --run-date $D --no-api
m ingestion.bronze_ingest --raw-dir data/raw --out-dir data/bronze
m transformations.run_silver --bronze-dir data/bronze --silver-dir data/silver
```

## 4. קובץ פגום מהספק

```bash
printf '{"event_id": "cut\n%.0s' 1 2 3 4 5 > data/payment_gateway/date=$D/broken.jsonl
m ingestion.stream_ingest --landing-dir data --out-dir data/bronze
m transformations.run_silver --bronze-dir data/bronze --silver-dir data/silver
```

**מה קורה:** ה-Bronze קולט הכול (הוא לא מפרש), ו-Silver נכשל: `event_parseable (5/5 rows failed)`. שורה פגומה אחת או שתיים היו נשלחות ל-**quarantine** (הסגר) והריצה הייתה ממשיכה. מעל הסף, הריצה נעצרת.

**אבחון:** קוראים את `data/silver/_dq_log`, ואת `_source_file` ב-Bronze כדי למצוא את הקובץ.

**תיקון:** מוחקים מ-Bronze את השורות של הקובץ הפגום ומבקשים מהספק קובץ תקין:

```bash
python -c "
from commissions_pipeline.utils.spark_session import get_spark
get_spark().sql(\"DELETE FROM delta.\`$PWD/data/bronze/payment_events\` WHERE _source_file LIKE '%broken.jsonl'\")"
m transformations.run_silver --bronze-dir data/bronze --silver-dir data/silver
```

**שאלת ראיון:** למה ה-checkpoint לא יקלוט את הקובץ הפגום שוב? כי הוא כבר רשום כנקלט. קובץ מתוקן חייב להגיע בשם חדש.

## 5. עמודה חובה נעלמה (schema drift)

```bash
f=$(ls data/raw/commission_transactions/ingest_date=$D/*.csv)
bad=data/raw/commission_transactions/ingest_date=2026-12-13
mkdir -p $bad
cut -d, -f1-2,4- $f | sed 's/TXN261214/TXNX/' > $bad/bad.csv   # בלי העמודה agent_id
touch $bad/_SUCCESS
m ingestion.bronze_ingest --raw-dir data/raw --out-dir data/bronze
m transformations.run_silver --bronze-dir data/bronze --silver-dir data/silver
```

**מה קורה:** הריצה נעצרת עם `agent_id_not_null`. **Schema drift** (סטיית סכמה) הוא שינוי במבנה הנתונים שהמקור שולח. עמודה חדשה היא אזהרה, עמודת חובה חסרה היא עצירה. **Data contract** (חוזה נתונים, קובץ ה-YAML ב-`contracts/`) קובע מה חובה.

**תיקון:** כמו בתרגיל 4: מוחקים את שורות הקובץ מ-Bronze ומקבלים קובץ תקין.

## 6. "למה הטבלה שלי ריקה?" (ב-Databricks, בלי לשבור כלום)

מריצים ב-SQL Editor:

```sql
SELECT count(*) FROM workspace.dev_<user>_commissions_gold.agent_commission_summary;
SELECT count(*) FROM workspace.dev_<user>_commissions_serving.gold_agent_commission_summary;
```

**מה קורה:** בראשונה אלפי שורות, בשנייה 0 (אם אינך בקבוצה `commissions_admins` ו-`agency_access` ריקה).

**אבחון:** ה-view מסנן שורות לפי סוכנות (**row-level security**, אבטחה ברמת שורה). זו לא תקלת נתונים אלא הרשאה. **תיקון:** מוסיפים שורה ל-`agency_access` שמקשרת קבוצה לסוכנות.

## איך ניגשים לכל תקלה

1. **איפה זה נכשל?** איזו משימה ב-Job, ומה ההודעה האחרונה.
2. **מה השתנה?** מסירה חדשה, קוד חדש, או הרשאה.
3. **היקף:** איזה תאריכים וטבלאות מושפעים, ומי משתמש בהם.
4. **תיקון בטוח:** האם אפשר להריץ שוב בלי לשכפל (idempotency)?
5. **מניעה:** איזו בדיקה הייתה תופסת את זה מוקדם יותר.
