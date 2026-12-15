## מה זה

חלוקה למחיצות מפצלת טבלה לתיקיות לפי ערך של עמודה (למשל חודש), כך ששאילתה עם סינון על העמודה קוראת רק את התיקיות הרלוונטיות. החלופה המודרנית ב-Delta היא Liquid Clustering: סידור הנתונים לפי עמודות בלי תיקיות קשיחות.

## מתי משתמשים

לטבלאות גדולות מאוד עם סינון קבוע על עמודה בעלת מעט ערכים. Databricks ממליצה על Liquid Clustering לטבלאות חדשות, כי אפשר לשנות את מפתח הקיבוץ בלי לשכתב את הנתונים.

## דוגמה

```sql
-- illustrative example
CREATE TABLE gold.payments (
  payment_id STRING, payment_date DATE, amount DOUBLE)
CLUSTER BY (payment_date);   -- Liquid Clustering, instead of PARTITIONED BY
```

## חלופות

Liquid Clustering, Z-ORDER, partitioning לפי תאריך, bucketing

## עלות ומורכבות

מחיצות רבות מדי יוצרות המון קבצים קטנים ופוגעות בביצועים, ובחירה שגויה קשה לתיקון. צריך להתאים למה שהשאילתות באמת מסננות.

## איפה זה בפרויקט

upsert_delta ו-write_delta ב-utils/delta_helpers.py מקבלים partition_by, ו-merge_into_silver מעביר אותו. ב-Free Edition הטבלאות קטנות, ולכן הנושא נלמד במודול האחסון.
