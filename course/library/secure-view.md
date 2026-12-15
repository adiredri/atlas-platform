## מה זה

תצוגה מאובטחת (secure view) היא view שמסנן שורות ומסתיר עמודות לפי זהות מי שקורא. כל קבוצה רואה אותו אותו שם טבלה אך תוצאה שונה, בלי להעתיק נתונים.

## מתי משתמשים

כשיש נתונים רגישים, כמו שם, אימייל וטלפון, ושימושים שונים צריכים רמות חשיפה שונות. אנליסטים שניגשים רק לתצוגה לא יכולים לעקוף אותה לטבלה הבסיסית.

## דוגמה

```sql
-- illustrative example
CREATE VIEW serving.agents AS
SELECT agent_id,
       CASE WHEN is_account_group_member('pii_readers') THEN email ELSE '***' END AS email
FROM silver.dim_agent;
```

## חלופות

Column masks ו-row filters של Unity Catalog מגדירים את אותו כלל על הטבלה עצמה. עותקים מנוקים של הטבלה פשוטים אך יוצרים כפילות ועלויות סנכרון.

## עלות ומורכבות

שכבת תצוגות היא עוד דבר לתחזק, וצריך לוודא שההרשאות על הטבלה הבסיסית סגורות. בדיקה שמקבלת משתמש פחות מורשה היא חובה.

## איפה זה בפרויקט

`src/commissions_pipeline/governance/policies.py` מייצר את ה-SQL (`secure_view_sql`, `grant_sql`) ו-ADR 0010 מסביר את הבחירה: אנליסטים מקבלים הרשאה רק על סכמת ההגשה.
