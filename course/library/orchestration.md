## מה זה

תזמור הוא "המנצח של התזמורת": הוא לא מעבד נתונים בעצמו, אלא מחליט איזו משימה רצה, מתי, אחרי איזו משימה, כמה פעמים לנסות שוב, ומי מקבל התראה. התלויות מתוארות כ-DAG, גרף מכוון בלי מעגלים.

## מתי משתמשים

בכל מערכת שיש בה יותר משלב אחד שרץ באופן קבוע. לא צריך כלי תזמור לסקריפט חד-פעמי.

## דוגמה

```yaml
# from resources/commissions_job.yml (shortened)
- task_key: check_sources
- task_key: ingest_payment_events
  depends_on: [{ task_key: check_sources }]
- task_key: silver_transform
  depends_on: [{ task_key: ingest_payment_events }, ...]
schedule:
  quartz_cron_expression: "0 0 20 * * ?"
  timezone_id: Asia/Jerusalem
```

## חלופות

Lakeflow Jobs, Apache Airflow, Dagster, Prefect, Azure Data Factory

## עלות ומורכבות

כלי תזמור מנוהל (כמו Lakeflow Jobs) כמעט ללא תחזוקה. תזמור בניהול עצמי (Airflow) נותן גמישות, אבל דורש לתפעל שרת, מסד נתונים ושדרוגים. המורכבות האמיתית היא בהגדרת תלויות, retries ו-backfill נכונים.

## איפה זה בפרויקט

resources/commissions_job.yml: ה-job היומי ב-20:00 לפי שעון ישראל, עם sensor, condition, fan-out ו-retries (ADR 0013).
