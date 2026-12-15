## מה זה

איכות נתונים (data quality) היא מידת ההתאמה של הנתונים לשימוש שלהם. מודדים אותה בכמה ממדים: שלמות, דיוק, עקביות, עדכניות, תקפות וייחודיות. בפועל זה אוסף של בדיקות אוטומטיות שרצות כחלק מהצינור.

## מתי משתמשים

תמיד, ובכל שכבה. בבדיקה בכניסה (Bronze) תופסים בעיות מקור. ב-Silver בודקים כללים עסקיים. לפני הפצה ל-Gold בודקים מפתחות וסכומים.

## דוגמה

```python
# illustrative example
checks = [
    Check("amount_positive", "commission amounts are > 0", positive("amount")),
    Check("pk_unique", "one row per transaction", unique("transaction_id")),
]
run_checks(df, checks, max_failure_ratio=0.02)
```

## חלופות

Great Expectations ו-Soda הם כלים חיצוניים עם ספריית בדיקות ודוחות. dbt tests מתאימים לצוותי dbt. ב-Lakeflow יש expectations מובנים. כל אחד מהם מוכר את אותו רעיון בעלות אינטגרציה אחרת.

## עלות ומורכבות

כל בדיקה עולה זמן ריצה, ודורשת בעלים שיחליט מה לעשות בכישלון. יותר מדי בדיקות יוצרות עייפות התראות, מעט מדי יוצרות אמון מדומה.

## איפה זה בפרויקט

מסגרת בדיקות משלנו, שהוחלט עליה ב-ADR 0002: `src/commissions_pipeline/dq/expectations.py` (`Check`, `run_checks`, `not_null`, `unique`, `positive`, `in_set`) ו-`src/commissions_pipeline/dq/gate.py`, שמכשיל את ה-CI כשיש כישלון חמור.
