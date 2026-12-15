# מעבדה 14: מקור תשלומים בזמן אמת

**מטרה:** להוסיף לפרויקט את הדפוס של מקור אירועים שמגיע דרך Kafka או Event Hubs, ולהבין מה משתנה בקליטה ומה נשאר ב-Silver.

## הקשר בריפו

היום שער התשלומים מוסר קובץ JSON Lines אחד ליום (`sources/layout.py`, `PAYMENT_GATEWAY`), `ingest_jsonl_stream` קולטת אותו עם checkpoint,
ו-`fact_premium_collections` מפרסרת, מסירה כפילויות לפי `event_id` ומכניסה רק מפתחות חדשים. המעבדה לא נוגעת בקוד הזה.
היא בונה **מודל קטן** של מה שהיה משתנה, ומוכיחה אותו בבדיקות.

## מה עושים

1. קראו את `reference/mini_kafka.py`: `Topic` עם מחיצות, `send` עם מפתח, `ConsumerGroup` עם `poll`, `commit` ו-`lag`.
2. כתבו (או עדכנו) `consumer.py` שמממש:
   - `Sink` אידמפוטנטי שמתעלם מ-`event_id` שכבר נראה,
   - `process_batch` בשני מצבים, `at_least_once` (כותבים ואז מאשרים) ו-`at_most_once` (מאשרים ואז כותבים), עם סימולציית קריסה,
   - רשימת dead letters להודעה פגומה, שלא עוצרת את האצווה,
   - `WindowAggregator` עם חלון נופל ו-watermark שסוגר חלון ואוסף אירועים מאוחרים מדי.
3. הריצו את הבדיקות, ונסו לשבור כל אחת בכוונה: להחליף את סדר הכתיבה והאישור, או להסיר את הסינון לפי `event_id`.

## מה היה משתנה בריפו (מפרט, לא קוד)

| קובץ | שינוי |
|---|---|
| `contracts/payment_events.yaml` | אין שינוי בעמודות. מוסיפים הערה על מפתח ה-topic (`policy_id`) |
| `ingestion/stream_ingest.py` | בלוק הקורא: `format("kafka")` במקום `cloudFiles`, עם `startingOffsets`, `failOnDataLoss=true` ו-`maxOffsetsPerTrigger` |
| `transformations/fact_premium_collections.py` | אין שינוי. זו הנקודה |
| `resources/commissions_job.yml` | טריגר שרץ כל כמה דקות במקום פעם ביום, ועלות מחושבת מחדש |
| `infra/terraform` | namespace ו-event hub (מעבדה 15) |

## בדיקה

```bash
ATLAS_LAB14_DIR=<התיקייה שלכם> python -m pytest course/labs/streaming/lab14_payment_stream/test_lab14.py -q
```

הבדיקות מוכיחות סדר בתוך מחיצה, קריאה שאינה מוחקת, כפילות מול איבוד, הבדל בין צרכן נאיבי לאידמפוטנטי, dead letters, שחזור מהיומן וסגירת חלונות.
הן לא בודקות רשת, שמירה, rebalancing או ביצועים.
