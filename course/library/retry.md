## מה זה

ניסיון חוזר (retry) הוא הרצה מחדש אוטומטית של פעולה שנכשלה, בהנחה שהכשל זמני: רשת, עומס או נעילה. כדי לא להכביד, מוסיפים השהיה שגדלה בכל ניסיון ורכיב אקראי.

## מתי משתמשים

בקריאות לרשת, ל-API ולשירותים חיצוניים. לא בשגיאות קבועות כמו 404 או קלט לא תקין, ולא בפעולות שאינן אידמפוטנטיות.

## דוגמה

```python
# src/commissions_pipeline/ingestion/fx_rates.py (shortened)
for attempt in range(1, attempts + 1):
    try:
        return fn()
    except PermanentError:
        raise
    except Exception:
        if attempt == attempts:
            raise
        sleep(random.uniform(0, base_delay * 2 ** (attempt - 1)))
```

## חלופות

Circuit breaker שמפסיק לנסות כשהשירות למטה, תור הודעות עם dead-letter queue, או ניסיון חוזר ברמת המתזמן (`max_retries` ב-job).

## עלות ומורכבות

ניסיון חוזר על פעולה שאינה אידמפוטנטית יוצר כפילויות. ניסיונות בכמה שכבות (קוד ומתזמן) מכפילים זה את זה, ולכן צריך לתעד מי אחראי.

## איפה זה בפרויקט

הפונקציה `with_retries` ב-`src/commissions_pipeline/ingestion/fx_rates.py`, והסבר ההחלטה ב-ADR 0014: 429 ו-5xx מנסים שוב, שגיאות 4xx אחרות נכשלות מיד. במתזמן, `max_retries` ב-`resources/commissions_job.yml`.
