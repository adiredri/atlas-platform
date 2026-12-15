## מה זה

Snowflake הוא מחסן נתונים מנוהל בענן שמפריד בין אחסון, חישוב ושירותי ענן. כל "warehouse" הוא אשכול חישוב שאפשר להפעיל, להשהות ולשנות גודל, והמשתמשים משלמים לפי זמן ריצה ואחסון.

## מתי משתמשים

ארגון שרוצה מחסן SQL פשוט לתפעול, לדוחות ולשיתוף נתונים. כשיש הרבה ML או Streaming, Databricks לרוב נוח יותר, אם כי השניים התקרבו מאוד.

## דוגמה

```sql
-- illustrative example
CREATE WAREHOUSE reporting WITH WAREHOUSE_SIZE = 'XSMALL' AUTO_SUSPEND = 60;
SELECT agent_id, SUM(amount) FROM payments GROUP BY agent_id;
```

## חלופות

Databricks SQL, Google BigQuery, Amazon Redshift, Microsoft Fabric Warehouse

## עלות ומורכבות

קל מאוד להתחיל, ועלות עלולה לגדול בלי שליטה אם warehouses נשארים פתוחים או שאילתות לא מיועלות. אין צורך בתפעול תשתית.

## איפה זה בפרויקט

לא בשימוש בפרויקט. בקורס הוא משמש כנקודת השוואה לגישת ה-Lakehouse.
