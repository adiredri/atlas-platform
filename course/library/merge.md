## מה זה

MERGE (או upsert) משווה טבלת יעד לנתונים חדשים לפי מפתח, ובפעולה אחת מעדכן שורות קיימות, מוסיף חדשות ואפשר גם למחוק. בטבלאות Delta זו טרנזקציה אחת, ולכן מקבלים הכל או כלום.

## מתי משתמשים

כל פעם שהנתונים מגיעים כשינויים ולא כתמונה מלאה: CDC, תיקונים, נתונים באיחור. לטעינה מלאה פשוט כותבים מחדש.

## דוגמה

```python
# src/commissions_pipeline/utils/delta_helpers.py (shortened)
condition = " AND ".join(f"target.{c} <=> source.{c}" for c in key_cols)
delta_table(spark, ref).alias("target")
    .merge(df.alias("source"), condition)
    .whenMatchedUpdateAll(condition=update_if)
    .whenNotMatchedInsertAll()
    .execute()
```

## חלופות

DELETE ואז INSERT, insert-overwrite לפי partition, Auto CDC ב-Pipelines הצהרתיים

## עלות ומורכבות

MERGE יקר יחסית כי הוא קורא ומשכתב קבצים. בטבלאות גדולות כדאי להגביל אותו במחיצה או בקיבוץ (clustering). כשהמקור מכיל כפילויות באותו מפתח, MERGE נכשל, ולכן מבצעים dedup לפניו.

## איפה זה בפרויקט

upsert_delta ו-merge_into_silver ב-transformations/_incremental.py: כל טבלת Silver נכתבת כך, עם תנאי "רק אם חדש יותר".
