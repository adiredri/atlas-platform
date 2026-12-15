## מה זה

סכמת כוכב מארגנת נתונים אנליטיים כך: טבלת עובדות במרכז (אירועים ומדדים, כמו תשלום וסכום) וסביבה טבלאות ממד שמתארות את ההקשר (סוכן, פוליסה, תאריך, מוצר). שאילתה מצרפת עובדה לממדים ומקבצת לפי מאפייניהם.

## מתי משתמשים

בשכבת ה-Gold ובכל מודל BI. לשימושים תפעוליים (OLTP) מתאימה מידול מנורמל.

## דוגמה

```sql
-- illustrative example
SELECT d.agency_name, SUM(f.commission_amount) AS total
FROM gold.fact_commission_transactions f
JOIN silver.dim_agent d ON f.agent_sk = d.agent_sk
GROUP BY d.agency_name;
```

## חלופות

Snowflake schema, Data Vault, One Big Table

## עלות ומורכבות

קל להבנה ומהיר לשאילתה, וכלי BI מכירים אותו. מחיר: כפילות בממדים ודרישה להחליט על גרנולריות מראש.

## איפה זה בפרויקט

docs/erd.md ו-docs/data_dictionary.md מציגים את הממדים והעובדות. transformations/dim_*.py ו-fact_*.py בונים אותם.
