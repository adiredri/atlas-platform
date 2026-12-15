## מה זה

SQL מתאר מה רוצים לקבל, והמנוע מחליט איך. אותה שפה עובדת במסדי נתונים, במחסנים, ב-Spark SQL וב-dbt, עם הבדלים קטנים בין "ניבים".

## מתי משתמשים

תמיד. גם בפרויקט Python, חלק גדול מהלוגיקה העסקית נכתב או נבדק ב-SQL.

## דוגמה

```sql
-- illustrative example
SELECT a.agent_id, SUM(t.commission_amount) AS total
FROM gold.fact_commission_transactions t
JOIN silver.dim_agent a ON t.agent_sk = a.agent_sk
GROUP BY a.agent_id;
```

## חלופות

אין לו חלופה אמיתית. DataFrame API הוא אותו רעיון בקוד.

## עלות ומורכבות

קל להתחיל, וקשה לשלוט בו: window functions, שאילתות מתאמות, תוכניות הרצה, וההבדלים בין ניבים (Spark SQL, T-SQL, DuckDB). השקעה בו מחזירה את עצמה בכל תפקיד דאטה.

## איפה זה בפרויקט

sql/dashboard/ ו-sql/monitoring/: שאילתות הדשבורדים והניטור. בקורס יש אקדמיית SQL שלמה על נתוני הפרויקט.
