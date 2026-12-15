## מה זה

כל טבלת Delta היא תיקייה של קבצי Parquet ולצידה יומן טרנזקציות (`_delta_log`). היומן קובע אילו קבצים שייכים לכל גרסה, וזה מה שמאפשר כתיבה אטומית, MERGE וחזרה לגרסה קודמת.

## מתי משתמשים

כמעט תמיד כשעובדים ב-Databricks. בסביבה מעורבת עם מנועים רבים, שוקלים גם Iceberg.

## דוגמה

```sql
-- illustrative example
MERGE INTO silver.fact_payments t
USING updates s ON t.payment_id = s.payment_id
WHEN MATCHED AND s.updated_at > t.updated_at THEN UPDATE SET *
WHEN NOT MATCHED THEN INSERT *;
```

## חלופות

Apache Iceberg, Apache Hudi.

## עלות ומורכבות

פורמט פתוח וחינמי, הנתונים נשארים בקבצי Parquet באחסון זול. העלות היא תחזוקה: OPTIMIZE ו-VACUUM.

## איפה זה בפרויקט

כל טבלאות ה-Bronze, ה-Silver וה-Gold כתובות כטבלאות Delta (ראו `write_delta` בקובץ `delta_helpers.py`).
