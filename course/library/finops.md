## מה זה

FinOps הוא משמעת של ניהול עלויות ענן: שיוך עלות לצוות או לצינור, מדידה לאורך זמן ואופטימיזציה. המטרה היא להבין כמה עולה כל יחידת ערך עסקי, ולא רק כמה עולה החשבון החודשי.

## מתי משתמשים

מרגע שיש משאבים בענן. בלי תיוג וחיוב לפי צוות, אין דרך לדעת מה יקר או מה אפשר לוותר עליו.

## דוגמה

```sql
-- illustrative example
SELECT usage_date, sum(usage_quantity) AS dbus
FROM system.billing.usage
WHERE custom_tags['domain'] = 'commissions'
GROUP BY usage_date;
```

## חלופות

כלי חיוב של הענן (Azure Cost Management, AWS Cost Explorer) וכלים חיצוניים כמו CloudHealth. כל כלי תלוי באיכות התיוג, ולכן התיוג חשוב מהכלי.

## עלות ומורכבות

דורש משמעת תיוג, בעלים לעלויות ותרבות של שיחה על כסף. אופטימיזציה אגרסיבית יכולה לפגוע בשירות, ולכן מודדים תמיד מול SLA.

## איפה זה בפרויקט

ה-job מתויג ב-`domain = commissions` ב-`resources/commissions_job.yml`, ו-`sql/monitoring/cost_per_run.sql` מחשב עלות לכל ריצה מטבלאות המערכת של Databricks. הערה בקובץ: על Free Edition הנתונים עשויים להיות מוגבלים.
