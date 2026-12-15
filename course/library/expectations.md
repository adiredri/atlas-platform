## מה זה

Expectations (או בדיקות נתונים) הן כללים שאומרים מה צריך להיות נכון בנתונים: העמודה לא NULL, המפתח ייחודי, הסכום חיובי. כל כלל מחזיר את השורות שנכשלו, וה-pipeline מחליט: להמשיך, להסגיר את השורות, או לעצור.

## מתי משתמשים

בכל מעבר בין שכבות, ובמיוחד לפני שנתונים מגיעים לצרכן. התחל בכללים בסיסיים ושפר לפי הכשלים שקרו בפועל.

## דוגמה

```python
# src/commissions_pipeline/dq/expectations.py
def not_null(col: str):
    return lambda df: df.filter(df[col].isNull())

def positive(col: str):
    return lambda df: df.filter((df[col].isNotNull()) & (df[col] <= 0))
```

## חלופות

Great Expectations, Soda, בדיקות dbt, expect_* ב-Pipelines הצהרתיים

## עלות ומורכבות

לכתוב כללים זול, אבל קשה לבחור סף: סף נמוך מדי עוצר pipeline על רעש, וסף גבוה מדי מפספס. בפרויקט משתמשים בשיעור וגם במינימום שורות מוחלט.

## איפה זה בפרויקט

dq/expectations.py ו-dq/gate.py, והבדיקות ב-tests/unit/test_dq_expectations.py ו-test_dq_failure_ratio.py. ADR 0002 ו-0003.
