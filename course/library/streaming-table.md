## מה זה

Streaming table (טבלת זרימה) היא טבלה ב-Lakeflow Spark Declarative Pipelines שמתעדכנת בצורה מצטברת: כל הרצה מעבדת רק נתונים חדשים מהמקור, ולא את כולם מחדש. היא כתובה כצהרה של מה צריך להיות, והמערכת דואגת ל-checkpoint ולסדר.

## מתי משתמשים

לקליטה מקבצים או מזרם שגדל כל הזמן, ולטבלאות Silver שמקבלות שינויים (CDC). לחישוב מחדש של תוצאה על כל הנתונים משתמשים ב-materialized view.

## דוגמה

```python
# illustrative example
dp.create_streaming_table(name="silver_policies")
dp.create_auto_cdc_flow(
    target="silver_policies", source="bronze_policies",
    keys=["policy_id"], sequence_by="updated_at",
)
```

## חלופות

Structured Streaming רגיל עם trigger של availableNow, Auto Loader עם MERGE ידני, או dbt עם מודל incremental. כל חלופה נותנת יותר שליטה ופחות אוטומציה.

## עלות ומורכבות

הטבלה נשלטת על ידי הצינור שיצר אותה, וכתיבה אליה מבחוץ אסורה. שינוי בהגדרה מחייב לעיתים רענון מלא, וצריך להבין איך checkpoint משפיע על מה שיעובד שוב.

## איפה זה בפרויקט

`pipelines/commissions_ldp.py` יוצר טבלאות Silver כ-streaming table עם `dp.create_streaming_table` ו-`dp.create_auto_cdc_flow`. ADR 0009 משווה בין Jobs רגילים לבין Lakeflow Declarative Pipelines.
