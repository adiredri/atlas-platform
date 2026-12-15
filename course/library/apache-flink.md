## מה זה

Flink הוא מנוע לעיבוד זרמים עם state: הוא זוכר מידע בין אירועים (ספירות, חלונות, צירופים), שומר אותו ב-checkpoints, ומבטיח עיבוד בדיוק פעם אחת בתוך המערכת. אפשר להריץ בו גם batch.

## מתי משתמשים

כשצריך השהיה של שניות או פחות, עיבוד מורכב לפי זמן האירוע וחלונות, או הרבה state. אם השהיה של דקות מספיקה, Spark Structured Streaming פשוט יותר.

## דוגמה

```sql
-- illustrative: Flink SQL, 5-minute tumbling window
SELECT window_start, agent_id, COUNT(*) AS payments
FROM TABLE(TUMBLE(TABLE events, DESCRIPTOR(event_time), INTERVAL '5' MINUTES))
GROUP BY window_start, window_end, agent_id;
```

## חלופות

Spark Structured Streaming, Kafka Streams, Apache Beam, ksqlDB

## עלות ומורכבות

חזק מאוד אבל תפעול מורכב: ניהול state, checkpoints, שדרוגים ותצורה. שירותים מנוהלים (Confluent, Ververica, Amazon Managed Service for Apache Flink) מקלים.

## איפה זה בפרויקט

לא בשימוש בפרויקט. מעבדת ההרחבה במודול 14 מדמה זרם תשלומים עם Spark, והקורס משווה לפלינק.
