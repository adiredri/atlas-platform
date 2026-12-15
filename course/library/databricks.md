## מה זה

Databricks נוסדה על ידי יוצרי Spark. היא מספקת compute מנוהל (כולל serverless), קטלוג וממשל (Unity Catalog), תזמור (Lakeflow Jobs), pipelines הצהרתיים, SQL warehouses ודשבורדים. רצה על Azure, AWS ו-GCP.

## מתי משתמשים

ארגון שרוצה Lakehouse אחד לכל סוגי העבודה, מ-ETL ועד ML. החיסרון: עלות ותלות בספק.

## דוגמה

```bash
# deploy and run the project bundle
databricks bundle deploy -t dev
databricks bundle run commissions_pipeline -t dev
```

## חלופות

Snowflake, Microsoft Fabric, Google BigQuery, Spark בניהול עצמי

## עלות ומורכבות

תמחור לפי צריכת חישוב (DBU) ועוד עלות ענן. יש גרסת Free Edition ללמידה, שבה הפרויקט הזה רץ. מורכבות בינונית: הרבה יכולות, ולכן חשוב לבחור נכון בין notebooks, jobs ו-pipelines.

## איפה זה בפרויקט

databricks.yml והתיקייה resources/: כל הפרויקט נפרס כ-Asset Bundle לסביבת Free Edition, עם CI/CD ב-GitHub Actions.
