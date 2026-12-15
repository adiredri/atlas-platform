## מה זה

Quarantine (הסגר) היא דרך לטפל בשורות פגומות בלי להעלים אותן: במקום למחוק או לתקן אוטומטית, מעבירים אותן לטבלה נפרדת שבה אפשר לבדוק אותן אחר כך. הצינור ממשיך לעבוד על השורות התקינות.

## מתי משתמשים

כשיש מעט שורות רעות ברורות, ושליחת התשלום לא יכולה לחכות לתיקון המקור. חשוב לקבוע גם סף: אם אחוז הפגומות גבוה מדי, זו כבר תקלה במקור וצריך לעצור.

## דוגמה

```python
# illustrative example
bad = df.filter("amount <= 0 OR policy_id IS NULL")
good = df.exceptAll(bad)
bad.write.mode("append").saveAsTable("silver_quarantine.commissions")
if bad.count() / max(df.count(), 1) > 0.02:
    raise RuntimeError("too many bad rows: stop the run")
```

## חלופות

מחיקה שקטה (אובדן כסף בלי עקבות), תיקון אוטומטי (שינוי נתונים כספיים בלי אישור המקור), או עצירה על כל שורה פגומה (שורה אחת חוסמת את כולם). ב-Lakeflow אפשר להשתמש ב-expectations עם drop ולספור בלוג האירועים.

## עלות ומורכבות

צריך לבחור סף ולהסביר אותו, לתחזק את טבלת ההסגר ולוודא שמישהו באמת מסתכל עליה. הסגר שאיש לא קורא הוא מחיקה בלבוש יפה.

## איפה זה בפרויקט

ADR 0003 מסביר למה בחרנו סף של 0.02. הבדיקות רצות ב-`src/commissions_pipeline/dq/expectations.py` (הפונקציה `run_checks`), השורות הפגומות נכתבות ל-`silver/_quarantine/<table>`, וב-`pipelines/commissions_ldp.py` יש טבלת `quarantine_<table>` מקבילה.
