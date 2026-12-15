## מה זה

Kafka שומר אירועים ב-topics המחולקים ל-partitions, לפי הסדר ולזמן מוגדר. יצרנים כותבים, צרכנים קוראים וזוכרים איפה עצרו (offset). פותח ב-LinkedIn ב-2011. מגרסה 4.0 הוא עובד בלי ZooKeeper, במצב KRaft בלבד.

## מתי משתמשים

אירועים בזמן אמת, ניתוק בין מערכות, או הרבה צרכנים לאותו זרם. לקובץ יומי, Kafka הוא תקורה מיותרת.

## דוגמה

```python
# illustrative example (not a file in the repo)
events = (spark.readStream.format("kafka")
  .option("kafka.bootstrap.servers", "broker:9092")
  .option("subscribe", "payment-events")
  .load())
```

## חלופות

Azure Event Hubs (תואם Kafka), Amazon Kinesis, Google Pub/Sub, Redpanda

## עלות ומורכבות

תפעול Kafka בעצמך הוא עבודה משמעותית: אשכול, replication, שדרוגים וניטור. שירותים מנוהלים (Confluent Cloud, Event Hubs) מורידים את הנטל במחיר גבוה יותר. מורכבות גבוהה בהבנת partitions, offsets ו-consumer groups.

## איפה זה בפרויקט

אין עדיין בפרויקט. מעבדת ההרחבה של מודול 14 מוסיפה מקור תשלומים דרך Kafka. ingestion/stream_ingest.py מדגים את אותו רעיון עם Auto Loader על קבצים.
