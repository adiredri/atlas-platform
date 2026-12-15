## מה זה

ארכיטקטורת מדליון מחלקת את הנתונים לשכבות שאיכותן עולה: Bronze שמור כמו שהגיע, Silver מנוקה ומאומת, Gold מכוון לשאלה עסקית. כל שכבה נבנית מהקודמת, כך שאפשר לבנות מחדש מלמטה אם מצאנו באג.

## מתי משתמשים

כמעט בכל פרויקט Lakehouse. לא חייבים בדיוק שלוש שכבות: לפעמים מוסיפים שכבת staging או שכבת serving נפרדת.

## דוגמה

```text
# resources/schemas.yml (comment at the top of the file)
#   <catalog>.commissions_bronze   raw, as-landed Delta tables + lineage columns
#   <catalog>.commissions_silver   cleaned, conformed, DQ-gated (+ dq_log, quarantine_*)
#   <catalog>.commissions_gold     business marts for BI
```

## חלופות

שכבות מודל קלאסי (staging, core, mart), Data Vault, Data Mesh

## עלות ומורכבות

עלות האחסון עולה כי נתונים נשמרים כמה פעמים, ויש יותר pipelines לתחזק. החסכון: בדיקות, שחזור ויכולת להסביר מאיפה כל מספר הגיע.

## איפה זה בפרויקט

ADR 0001 ו-docs/architecture.md. src/commissions_pipeline/ingestion/ הוא Bronze, transformations/ הוא Silver, ו-aggregations/ הוא Gold.
