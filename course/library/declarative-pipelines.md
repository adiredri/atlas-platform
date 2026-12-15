## מה זה

ב-Pipelines הצהרתיים מגדירים את הטבלאות ואת הכללים שלהן, ולא את סדר ההרצה. המנוע מסיק את הסדר מהתלויות, מנהל checkpoints, מיישם expectations ומפעיל Auto CDC. הכלי התחיל בשם Delta Live Tables, והשם של Databricks התעדכן כמה פעמים: Lakeflow Spark Declarative Pipelines.

## מתי משתמשים

כשרוצים פחות קוד תשתיתי ויותר הצהרה, ובמיוחד עם Streaming ו-CDC. כשנדרשת שליטה מלאה בלוגיקה או בסדר, job רגיל גמיש יותר.

## דוגמה

```python
# pipelines/commissions_ldp.py (shortened)
from pyspark import pipelines as dp
# declare tables; Databricks infers the order from dependencies
```

## חלופות

Jobs רגילים (כמו הפרויקט), dbt, Delta Live Tables בגרסאות ישנות, Dagster

## עלות ומורכבות

מוריד קוד ותפעול, אבל מגביל גמישות ויוצר תלות בפלטפורמה. דיבוג שונה מ-job רגיל, כי הכל רץ דרך המנוע.

## איפה זה בפרויקט

pipelines/commissions_ldp.py ו-resources/pipelines.yml: אותה ארכיטקטורה כ-LDP. ADR 0009 משווה בין השתיים. ה-pipeline הוטמע אך עדיין לא הורץ.
