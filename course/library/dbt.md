## מה זה

כל מודל ב-dbt הוא קובץ SQL. הפונקציה ref() יוצרת תלות בין מודלים, ו-dbt בונה מהן גרף, מריץ לפי הסדר, ומריץ בדיקות כמו unique ו-not_null. זה הכלי המרכזי של Analytics Engineers. באמצע 2026 dbt Labs התמזגה עם Fivetran.

## מתי משתמשים

טרנספורמציות שאפשר לבטא ב-SQL בתוך מחסן או Lakehouse. לוגיקה מורכבת ב-Python מתאימה יותר ל-Spark.

## דוגמה

```sql
-- models/agent_paid.sql (illustrative example)
select agent_id, sum(amount) as paid
from {{ ref('fact_payments') }}
group by agent_id
```

## חלופות

SQLMesh, Lakeflow Declarative Pipelines, Dataform

## עלות ומורכבות

dbt Core הוא קוד פתוח וחינמי, ויש גם שירות מנוהל בתשלום. קל מאוד להתחיל, ובפרויקטים גדולים צריך משמעת בשמות, בדיקות ותיעוד כדי שהגרף לא יהפוך לסבך.

## איפה זה בפרויקט

לא בשימוש בפרויקט. שכבת ה-Gold מקבילה למה שהיה נכתב ב-dbt, ובקורס יש תרגיל שמתרגם מודל אחד לשני הצדדים.
