## מה זה

כל טבלת Delta היא תיקייה של קבצי Parquet ולצידה יומן טרנזקציות (_delta_log). היומן קובע אילו קבצים שייכים לכל גרסה, וזה מה שמאפשר כתיבה אטומית, MERGE וחזרה לגרסה קודמת.

## מתי משתמשים

כמעט תמיד כשעובדים ב-Databricks. בסביבה מעורבת עם מנועים רבים, שוקלים גם Iceberg.

## דוגמה

```sql
-- illustrative example
MERGE INTO silver.fact_payments t
USING updates s ON t.payment_id = s.payment_id
WHEN MATCHED AND s.updated_at > t.updated_at THEN UPDATE SET *
WHEN NOT MATCHED THEN INSERT *;

-- time travel
SELECT * FROM silver.fact_payments VERSION AS OF 12;
```

## חלופות

Apache Iceberg, Apache Hudi

## עלות ומורכבות

פורמט פתוח וחינמי, הנתונים נשארים בקבצי Parquet באחסון זול. העלות היא תחזוקה: OPTIMIZE ו-VACUUM, וניהול גרסאות של protocol כשמשדרגים.

## איפה זה בפרויקט

src/commissions_pipeline/utils/delta_helpers.py: upsert_delta ו-scd2_merge בנויים על MERGE של Delta, וכל שכבות Bronze, Silver ו-Gold הן טבלאות Delta.
