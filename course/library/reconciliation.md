## מה זה

התאמה (reconciliation) היא השוואה בין שתי תצוגות של אותו מספר, למשל מה שנגבה מול מה שחושב כעמלה, כדי לגלות פערים. כל פער הוא אחד משניים: מוסבר (יש לו סיבה ידועה) או שבר (דורש חקירה).

## מתי משתמשים

בכל תהליך שבו כסף עובר ממערכת למערכת: תשלומים, עמלות, החזרים. היא גם הבדיקה האחרונה לפני שמפיצים דוח לצרכנים.

## דוגמה

```sql
-- illustrative example
SELECT p.period, p.paid, c.calculated, p.paid - c.calculated AS diff
FROM paid_by_period p
JOIN calculated_by_period c USING (period)
WHERE abs(p.paid - c.calculated) > 0.01;
```

## חלופות

בדיקות נקודתיות (ספירת שורות וסכום בקרה), השוואה סטטיסטית של התפלגויות, או תהליך ידני בגיליון. אוטומציה חוסכת זמן וחושפת פערים מוקדם.

## עלות ומורכבות

צריך להסכים על מקור האמת ועל סף סטייה. בלי טבלה של פערים מוסברים, התאמה גדלה לרשימה שאף אחד לא סומך עליה.

## איפה זה בפרויקט

`src/commissions_pipeline/aggregations/reconciliation_report.py` מייצר את הדוח, `premium_collection_recon.py` משווה פרמיות לגבייה, ו-`sql/dashboard/02_reconciliation.sql` מציג אותו בדשבורד.
