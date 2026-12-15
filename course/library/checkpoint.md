## מה זה

Checkpoint (נקודת בדיקה) הוא מקום שבו זרם שומר מה כבר עיבד. אם הריצה נעצרת או נכשלת, הריצה הבאה ממשיכה משם, בלי לעבד שוב ובלי לדלג על נתונים.

## מתי משתמשים

בכל זרם: Structured Streaming, Auto Loader וצינורות Lakeflow. בלי checkpoint, כל התחלה מחדש מעבדת הכול או מאבדת נתונים.

## דוגמה

```python
# illustrative example
(df.writeStream
   .option("checkpointLocation", "/Volumes/main/commissions/_chk/payments")
   .trigger(availableNow=True)
   .toTable("bronze.payments"))
```

## חלופות

טבלת מניפסט ידנית שרושמת אילו קבצים נקלטו, או שמירת ה-offset האחרון בטבלת בקרה. שניהם עובדים, אך דורשים לבנות ולתחזק את מה ש-checkpoint נותן מובנה.

## עלות ומורכבות

אסור למחוק או לשנות checkpoint של זרם פעיל בלי להבין השלכות. שינוי בלוגיקה או בסכמה של הזרם עלול לדרוש checkpoint חדש, וזה מעבד היסטוריה מחדש.

## איפה זה בפרויקט

`src/commissions_pipeline/ingestion/stream_ingest.py` קורא עם Auto Loader וכותב עם `checkpointLocation` ועם `trigger(availableNow=True)`. מיקום ה-checkpoint נקבע ב-`sources/layout.py` (`checkpoint_dir`). ADR 0006 מסביר את הקליטה ההדרגתית.
