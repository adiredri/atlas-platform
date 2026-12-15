## מה זה

Unity Catalog הוא שכבת הממשל של Databricks. כל טבלה מזוהה בשלושה חלקים: catalog.schema.table. הוא מנהל הרשאות (GRANT), מיסוך עמודות וסינון שורות, תגיות, ו-lineage אוטומטי בין טבלאות ועמודות. קיים גם פרויקט קוד פתוח בשם Unity Catalog.

## מתי משתמשים

בכל סביבת Databricks מודרנית. הוא הופך הרשאות לנתונים (קבוצות והרשאות) ולא לקוד שמפוזר בין notebooks.

## דוגמה

```sql
-- src/commissions_pipeline/governance/policies.py (grant_sql, shortened)
GRANT USE SCHEMA, SELECT ON SCHEMA `<catalog>`.`commissions_serving` TO `commissions_analysts`;
-- analysts read only the serving views; engineers also read bronze, silver and gold
```

## חלופות

Hive Metastore, Microsoft Purview, AWS Lake Formation, Snowflake Horizon, DataHub

## עלות ומורכבות

הקטלוג נכלל בפלטפורמה. המורכבות היא בתכנון מבנה (catalogs לסביבות, schemas לשכבות) ובמדיניות הרשאות שלא הופכת לבלגן.

## איפה זה בפרויקט

governance/policies.py מייצר את ה-views המסוכמים, פונקציות המיסוך וה-GRANTs, ו-ADR 0010 מסביר את העיצוב.
