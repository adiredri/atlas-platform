## מה זה

Lakeflow Jobs (בעבר Databricks Workflows) הוא מתזמן העבודות של Databricks: מגדירים משימות, תלויות ביניהן, תזמון, ניסיונות חוזרים והתראות. כל משימה יכולה להריץ מחברת, סקריפט פייתון, פקודת SQL או צינור.

## מתי משתמשים

כשהעבודה שייכת ל-Databricks ורוצים תזמור קרוב לנתונים ובלי שרת נוסף. למערכות רב-ענניות או עם הרבה כלים מחוץ ל-Databricks שוקלים Airflow או Dagster.

## דוגמה

```yaml
# illustrative example
tasks:
  - task_key: ingest
    max_retries: 2
  - task_key: silver
    depends_on: [{ task_key: ingest }]
    run_if: NONE_FAILED
```

## חלופות

Apache Airflow, Dagster, Prefect, Azure Data Factory. הבחירה נקבעת לפי היכן רצים רוב העומסים, כמה צוות מכיר את הכלי, ואיך מנהלים תלויות בין מערכות.

## עלות ומורכבות

הגדרה נוחה ב-YAML דרך Asset Bundles, אך הלוגיקה המורכבת (תנאים, הסתעפויות) מוגבלת יותר מקוד פייתון חופשי. הכלי מקשר אותך ל-Databricks.

## איפה זה בפרויקט

`resources/commissions_job.yml` מגדיר את `commissions_pipeline` (כל יום ב-20:00, עם חיישן, ארבע קליטות מקבילות ושלבי Silver ו-Gold) ו-`commissions_backfill` להרצה לפי דרישה. ההחלטה מוסברת ב-ADR 0013.
