## מה זה

Iceberg הוא פורמט טבלאות פתוח שמנהל רשימה של קבצים בעזרת מטא-דאטה בשכבות (snapshots, manifests). הוא תומך בטרנזקציות, time travel, התפתחות סכמה ובמחיצות "נסתרות" שהמשתמש לא צריך להכיר. נתמך בהרבה מנועים: Spark, Trino, Flink, Snowflake ועוד.

## מתי משתמשים

כשמשתמשים בכמה מנועים על אותם נתונים, או כשרוצים להימנע מנעילה לספק אחד. ב-Databricks אפשר לעבוד גם עם Delta בצורה שמאפשרת קריאה כ-Iceberg.

## דוגמה

```sql
-- illustrative example
CREATE TABLE lake.payments (
  payment_id string, payment_date date, amount double)
USING iceberg
PARTITIONED BY (months(payment_date));
```

## חלופות

Delta Lake, Apache Hudi

## עלות ומורכבות

פתוח וחינמי, אבל דורש קטלוג (REST, Glue, Polaris) ותחזוקה (compaction, expire snapshots). הבחירה בין Iceberg ל-Delta נעשית לפי האקוסיסטם שלך.

## איפה זה בפרויקט

לא בשימוש בפרויקט, שמשתמש ב-Delta. הקורס מציג השוואה בין השניים במודול האחסון.
