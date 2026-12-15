## מה זה

פעולה אידמפוטנטית נותנת אותה תוצאה גם כשמריצים אותה פעם אחת וגם כשמריצים אותה עשר פעמים. ב-pipeline זה אומר: שהרצה חוזרת אחרי כשל, או backfill, לא יוצרת כפילויות ולא משנה נתונים שכבר נכונים. מתמטית: f(f(x)) = f(x).

## מתי משתמשים

תמיד. כל retry, כל backfill וכל הרצה חוזרת ידנית תלויים בזה. הדרכים הנפוצות: MERGE לפי מפתח, כתיבה ל-partition במקום append, ומניפסט של קבצים שכבר נקלטו.

## דוגמה

```python
# src/commissions_pipeline/utils/delta_helpers.py
update_if = f"source.{newer_col} >= target.{newer_col}" if newer_col else None
(delta_table(spark, ref).alias("target")
    .merge(df.alias("source"), condition)
    .whenMatchedUpdateAll(condition=update_if)
    .whenNotMatchedInsertAll()
    .execute())
```

## חלופות

insert-overwrite לפי partition, מפתח דה-דופליקציה בקליטה, exactly-once ב-Kafka (בתוך מערכת אחת)

## עלות ומורכבות

דורש לבחור מפתח עסקי נכון ולחשוב על סדר אירועים. קשה לקבל אידמפוטנטיות אמיתית כשיש תופעות לוואי חיצוניות, כמו שליחת מייל או קריאת API.

## איפה זה בפרויקט

upsert_delta ב-utils/delta_helpers.py, ומניפסט הקבצים ב-ingestion/bronze_ingest.py. ADR 0006 מסביר את הגישה, והבדיקות ב-tests/unit/test_incremental_edge_cases.py.
