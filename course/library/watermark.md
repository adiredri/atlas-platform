## מה זה

Watermark הוא סימן שמצביע עד איפה כבר עיבדנו. בהרצה הבאה קוראים רק מה שאחריו. בעיבוד זרמים יש לו משמעות נוספת: כמה זמן מחכים לאירועים שמאחרים לפני שסוגרים חלון.

## מתי משתמשים

בכל טעינה אינקרמנטלית שבה לא רוצים לקרוא את כל המקור מחדש. חשוב לבחור עמודה שתמיד עולה, ולהוסיף חפיפה קטנה כדי לא לפספס נתונים באיחור.

## דוגמה

```python
# src/commissions_pipeline/transformations/_incremental.py (shortened)
w = Window.partitionBy(*contract.primary_key).orderBy(
    F.col(WATERMARK_COL).desc_nulls_last(),
    F.col("_source_file").desc_nulls_last(),
)
```

## חלופות

Auto Loader (מעקב קבצים בלי watermark ידני), CDC עם LSN או offset, Delta Change Data Feed

## עלות ומורכבות

ברור וזול, אבל שביר אם העמודה משתנה בלי להתקדם (תיקון עם תאריך ישן) או כשנתונים מגיעים באיחור. לכן מוסיפים MERGE והחלטה מפורשת מה עושים עם איחורים.

## איפה זה בפרויקט

transformations/_incremental.py ו-ADR 0006 ו-0008. ב-Gold, late_adjustments.py מציג מה קורה כשנתון מגיע אחרי סגירת התקופה.
