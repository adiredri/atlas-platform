## מה זה

Fabric היא פלטפורמת SaaS של Microsoft שמאחדת בשירות אחד Lakehouse, מחסן, Data Factory, Real-Time Intelligence ו-Power BI. כל הנתונים נשמרים ב-OneLake, בפורמט Delta, והחישוב נקנה כ-capacity משותפת.

## מתי משתמשים

ארגון Microsoft שרוצה סביבת BI ודאטה מאוחדת עם פחות תפעול. Databricks נבחרת כשצריך שליטה, ML רב, או רב-ענן.

## דוגמה

```sql
-- illustrative: a Fabric Lakehouse table is Delta, readable from Spark and SQL
SELECT agent_id, SUM(net_payment_amount) FROM payments GROUP BY agent_id;
```

## חלופות

Databricks, Snowflake, Azure Synapse (Microsoft מכוונת את הלקוחות להעביר ל-Fabric)

## עלות ומורכבות

תמחור לפי capacity ו-OneLake לפי נפח, ומשתנה לפי אזור ופרמיה. קל להתחיל, וקשה לחזות עלות מתחת לעומס משתנה.

## איפה זה בפרויקט

לא בשימוש בפרויקט. הקורס משווה בינו לבין Databricks במודול הארכיטקטורה והענן.
