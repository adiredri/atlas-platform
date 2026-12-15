## מה זה

Auto Loader הוא מקור הקריאה cloudFiles ב-Databricks: הוא מגלה קבצים חדשים בתיקייה באחסון, זוכר אילו כבר נקלטו (ב-checkpoint), ומטפל בהתפתחות סכמה, כולל עמודה לנתונים שלא התאימו (rescued data).

## מתי משתמשים

כשקבצים נוחתים בתיקייה באופן רציף ורוצים לקלוט רק חדשים, ללא ניהול מניפסט ידני. לקבצים בודדים וידועים מראש, קריאה רגילה מספיקה.

## דוגמה

```python
# src/commissions_pipeline/ingestion/stream_ingest.py (shortened)
spark.readStream.format("cloudFiles")
    .option("cloudFiles.format", "text")
```

## חלופות

מניפסט קבצים ידני (כמו בקליטת ה-CSV בפרויקט), Spark Structured Streaming על תיקייה, Lakeflow Connect, Fivetran

## עלות ומורכבות

פשוט כמעט לגמרי, וזול בפרויקטים קטנים. במצב מבוסס התראות (file notification) צריך תשתית נוספת בענן, ובגדלים ענקיים הבחירה בין listing להתראות חשובה.

## איפה זה בפרויקט

ingestion/stream_ingest.py קולט את אירועי התשלום ואת ה-CDC של ה-CRM. bronze_ingest.py מיישם את אותו רעיון ב-CSV באופן מפורש, ו-ADR 0006 מסביר למה.
