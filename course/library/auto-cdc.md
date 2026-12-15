## מה זה

AUTO CDC הוא flow ב-Lakeflow שמחיל זרם של שינויים (יצירה, עדכון, מחיקה) על טבלת יעד לפי מפתח וסדר רצף. הוא מטפל בשינויים שהגיעו שלא בסדר, בכפילויות ובסימון מחיקה, והופך לחוק פשוט את מה שבלעדיו הוא MERGE מורכב.

## מתי משתמשים

כשמקבלים יומן שינויים ממערכת מקור (CDC), ורוצים טבלה עדכנית או היסטוריה בסגנון SCD1 או SCD2.

## דוגמה

```python
# illustrative example
dp.create_auto_cdc_flow(
    target="dim_agent_crm",
    source="bronze_crm_cdc",
    keys=["agent_id"],
    sequence_by="lsn",
    apply_as_deletes=F.expr("op = 'D'"),
    stored_as_scd_type=2,
)
```

## חלופות

MERGE ידני עם dedup לפי מספר רצף, או כלי חיצוני כמו Debezium עם צרכן מותאם. MERGE ידני נותן שליטה מלאה ודורש טיפול בכל מקרה קצה.

## עלות ומורכבות

הוא תלוי בעמודת רצף אמינה. אם סדר השינויים במקור לא מוגדר טוב, התוצאה שגויה בשקט. כדאי לבדוק מקרי קצה: מחיקה ואז יצירה מחדש, ושינוי כפול באותו רגע.

## איפה זה בפרויקט

ב-`pipelines/commissions_ldp.py` נקרא `dp.create_auto_cdc_flow`, ובגרסת ה-Jobs הלוגיקה המקבילה היא ב-`src/commissions_pipeline/transformations/dim_agent_crm.py`. מספר הרצף הוא ה-LSN מהחוזה `contracts/crm_agent_cdc.yaml`.
