## מה זה

DuckDB הוא מסד נתונים אנליטי שרץ בתוך תהליך Python או שורת פקודה, בלי שרת. הוא עמודתי, מהיר, קורא Parquet ו-CSV ישירות, ותומך ב-SQL עשיר, כולל QUALIFY ופונקציות חלון.

## מתי משתמשים

ניתוח נתונים בגודל של עד מאות GB על מחשב אחד, בדיקות מקומיות, ופיתוח מהיר. כשהנתונים גדולים ממחשב אחד, צריך מנוע מבוזר כמו Spark.

## דוגמה

```sql
-- illustrative example
SELECT agent_id, SUM(net_payment_amount) AS paid
FROM read_parquet('payments/*.parquet')
GROUP BY agent_id
QUALIFY ROW_NUMBER() OVER (ORDER BY paid DESC) <= 10;
```

## חלופות

pandas, Polars, SQLite, Apache Spark

## עלות ומורכבות

חינמי ופשוט מאוד, אבל חד-צומתי: אין אשכול, ולכן לא מחליף Spark לעומסי עתק. מתאים מאוד לבדיקות ולכלי עזר.

## איפה זה בפרויקט

בקורס, תרגילי ה-SQL רצים על מנוע בתוך הדפדפן, ו-DuckDB-wasm הוא המועמד המועדף (הבחירה הסופית ב-ADR 0015). בפרויקט עצמו הוא לא בשימוש.
