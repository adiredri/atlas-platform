## מה זה

ב-Airflow כל pipeline הוא קובץ Python שמגדיר DAG של משימות. ה-scheduler מריץ לפי לוח זמנים, ה-UI מראה כל הרצה, ויש אלפי חיבורים מוכנים למערכות. פותח ב-Airbnb ב-2014. גרסה 3.0 יצאה באפריל 2025.

## מתי משתמשים

תזמור של הרבה מערכות שונות, לא רק Databricks. אם הכול רץ ב-Databricks, Lakeflow Jobs פשוט יותר.

## דוגמה

```python
# illustrative example (not a file in the repo)
with DAG("commissions", schedule="0 20 * * *",
         start_date=datetime(2026, 1, 1), catchup=False):
    ingest = PythonOperator(task_id="ingest", python_callable=ingest_all)
    silver = PythonOperator(task_id="silver", python_callable=run_silver)
    ingest >> silver
```

## חלופות

Lakeflow Jobs, Dagster, Prefect, Azure Data Factory

## עלות ומורכבות

חינמי כקוד פתוח, אבל מתפעלים שרת, מסד, workers ושדרוגים. אפשר להשתמש בשירות מנוהל (Astronomer, MWAA, Cloud Composer). עקומת הלמידה בינונית, ובדיקות על DAG לא טריוויאליות.

## איפה זה בפרויקט

בפרויקט משתמשים ב-Lakeflow Jobs. ADR 0013 מסביר למה, ומה היה משתנה אילו המערכת היתה מערבת כלים מחוץ ל-Databricks.
