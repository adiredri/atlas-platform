## מה זה

Spark מקבל קוד שמתאר מה לעשות בנתונים, בונה ממנו תוכנית חישוב, ומחלק אותה ל-tasks שרצים במקביל על executors. החישוב "עצל": שום דבר לא רץ עד שמבקשים תוצאה, כמו כתיבה או count. נולד ב-UC Berkeley ב-2009 והפך לפרויקט Apache.

## מתי משתמשים

נתונים שלא נכנסים בנוחות למחשב אחד, או עיבוד שצריך לרוץ באופן קבוע ואמין. לקובץ של כמה מגה, pandas או DuckDB מהירים ופשוטים יותר.

## דוגמה

```python
# illustrative example (not a file in the repo)
from pyspark.sql import functions as F

paid = (spark.read.table("silver.fact_payments")
        .groupBy("agent_id")
        .agg(F.sum("amount").alias("paid")))
paid.write.mode("overwrite").saveAsTable("gold.agent_paid")
```

## חלופות

DuckDB ו-Polars (מחשב אחד), Snowflake ו-BigQuery (SQL מנוהל), Apache Flink (Streaming)

## עלות ומורכבות

Spark עצמו הוא קוד פתוח וחינמי, והעלות היא של האשכולות. הקושי: לכוון ביצועים (shuffle, skew, מחיצות) ולהבין את תוכנית ההרצה. בפלטפורמה מנוהלת כמו Databricks הרבה מהתפעול נעלם.

## איפה זה בפרויקט

src/commissions_pipeline/transformations/: כל טרנספורמציות ה-Silver כתובות ב-PySpark, וגם ה-Gold ב-aggregations/.
