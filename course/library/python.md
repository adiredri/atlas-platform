## מה זה

שפה קריאה, עם ספריות לכל צורך. ב-Data Engineering משתמשים בה לכתיבת pipelines (PySpark), בדיקות (pytest), תזמור, וקריאה ל-APIs.

## מתי משתמשים

כמעט תמיד, לצד SQL. מה שאפשר לכתוב ב-SQL פשוט, עדיף ב-SQL.

## דוגמה

```python
# illustrative example
rows = [{"agent": "A-1042", "amount": 1200},
        {"agent": "A-7", "amount": 800}]
total = sum(r["amount"] for r in rows)
print(total)  # 2000
```

## חלופות

Scala, Java, SQL

## עלות ומורכבות

חינמית, קלה ללמידה, והאקוסיסטם הגדול ביותר. החולשה: מהירות בקוד שאינו מבוסס על ספריות מקומפלות, וניהול תלויות (גרסאות, סביבות) שהוא מקור לבעיות גם בפרויקט הזה (ADR 0011).

## איפה זה בפרויקט

src/commissions_pipeline/: כל קוד ה-pipeline, וכן tests/ עם pytest.
