## מה זה

Power BI הוא כלי ה-BI של Microsoft: מודל סמנטי (טבלאות וקשרים ומדדי DAX), דוחות ודשבורדים, ושירות בענן לשיתוף. המודל מבוסס על סכמת כוכב, ולכן מי שבא מ-BI מכיר כבר את הבסיס.

## מתי משתמשים

דוחות וניתוח ארגוניים, במיוחד בארגוני Microsoft. הוא הצרכן העיקרי של שכבת ה-Gold.

## דוגמה

```dax
// illustrative DAX measure
Total Commission = SUM ( fact_commission[commission_amount] )
```

## חלופות

Tableau, Looker, Metabase, Apache Superset, דשבורדים של Databricks

## עלות ומורכבות

מחיר לפי משתמש או capacity. מורכבות: ביצועים של מודל גדול, שימוש נכון ב-Import מול DirectQuery מול Direct Lake, והגדרות מדדים עקביות.

## איפה זה בפרויקט

לא בשימוש בפרויקט: הוא משתמש בדשבורדים של Databricks (sql/dashboard). עבורך זה גשר טבעי: ה-Gold הוא מקור למודל סמנטי.
