## מה זה

SCD Type 2 (ממד משתנה לאט, סוג 2) שומר היסטוריה: כשמאפיין של ישות משתנה, הגרסה הישנה נסגרת עם תאריך סיום, ונוצרת שורה חדשה עם תאריך התחלה. כך אפשר לענות "באיזו סוכנות היה הסוכן בזמן התשלום", ולא רק "באיזו סוכנות הוא עכשיו".

## מתי משתמשים

כשצריך לנתח עובדות לפי המצב שהיה בזמנן: סוכנות, דרגת עמלה, סטטוס. לתיקון טעות פשוט מתאים SCD Type 1 שדורס את הערך.

## דוגמה

```python
# src/commissions_pipeline/utils/delta_helpers.py
# null-safe comparison: a change from NULL to a value is still a change
change_condition = " OR ".join(
    f"NOT (target.{c} <=> source.{c})" for c in tracked_cols
)
```

## חלופות

SCD Type 1 (דריסה), snapshot יומי של הטבלה, Delta Change Data Feed, Data Vault satellites

## עלות ומורכבות

הטבלה גדלה עם כל שינוי, והצירופים צריכים לדעת לבחור גרסה לפי תאריך. הכי מסובך: הבדיקה נכונה רק עם השוואה בטוחה ל-NULL, וטיפול בשינויים שמגיעים באיחור.

## איפה זה בפרויקט

utils/delta_helpers.py (scd2_merge) ו-transformations/dim_agent.py. ADR 0008 מכסה נתונים באיחור, ושיעור הזהב m05-l3 עוסק בנושא כולו.
