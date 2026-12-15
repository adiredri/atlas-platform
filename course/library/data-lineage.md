## מה זה

Lineage מתעד מאיפה כל טבלה ועמודה נבנו, ואילו טבלאות ודוחות תלויים בהן. מסתכלים עליו לאחור (מאיפה המספר הזה) ולפנים (מה ישבר אם אשנה עמודה).

## מתי משתמשים

בכל ארגון עם יותר מכמה טבלאות: לניתוח השפעה, לחקירת באג ולביקורת. לפרויקט קטן אפשר גם לשלוף אותו מהקוד.

## דוגמה

```sql
-- illustrative: Unity Catalog exposes lineage as system tables
SELECT source_table_full_name, target_table_full_name
FROM system.access.table_lineage
WHERE target_table_full_name LIKE '%gold%';
```

## חלופות

OpenLineage, DataHub, Microsoft Purview, תיעוד ידני

## עלות ומורכבות

ב-Unity Catalog נאסף אוטומטית עבור שאילתות ופעולות נתמכות, עם מגבלות. פתרונות חיצוניים דורשים הטמעה בכלים. החולשה הנפוצה: lineage שחסר באזורים שבהם הקוד לא עובר דרך המנוע.

## איפה זה בפרויקט

מרכז הפרויקט באתר מציג lineage מחושב מהקוד והחוזים (WS-G), ו-ADR 0010 מזכיר את lineage כחלק מהממשל.
