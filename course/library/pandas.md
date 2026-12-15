## מה זה

pandas מציגה טבלה בזיכרון (DataFrame) עם פעולות סינון, צירוף וקיבוץ. הנתונים יושבים בזיכרון של מחשב אחד, ולכן היא מהירה וגמישה, אבל מוגבלת בגודל.

## מתי משתמשים

ניתוח נתונים קטן ובינוני, חקירה, הכנת נתונים למודל. בנתונים גדולים עוברים ל-Spark (גם עם pandas API on Spark), ל-Polars או ל-DuckDB.

## דוגמה

```python
# illustrative example
import pandas as pd
df = pd.read_csv("payments.csv", parse_dates=["payment_date"])
top = df.groupby("agent_id")["net_payment_amount"].sum().nlargest(10)
```

## חלופות

Polars, DuckDB, Apache Spark (PySpark)

## עלות ומורכבות

חינמית ופשוטה מאוד. הצד הקשה: ביצועים וזיכרון בנתונים גדולים, וטעויות טיפוסים שקטות עם NULL ותאריכים.

## איפה זה בפרויקט

ספריה בשימוש ב-generate_synthetic_data.py ובבדיקות. את הלוגיקה העסקית כותבים ב-PySpark. pandas ו-numpy מוגדרות ללא הגבלת גרסה, כדי לא להתנגש בגרסאות שמגיעות עם ה-runtime של Databricks (ADR 0011).
