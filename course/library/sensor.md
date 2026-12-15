## מה זה

חיישן (sensor) הוא משימה שממתינה לתנאי חיצוני, כמו הגעת קובץ או סיום תהליך במערכת אחרת, ורק אז משחררת את המשימות שאחריה. הוא מחליף הרצה בשעה קבועה בתקווה שהנתונים כבר שם.

## מתי משתמשים

כשהמקור לא מתחייב לשעה, כשיש הרבה מקורות עם שעות שונות, או כשהרצה על נתונים חסרים מזיקה יותר מהמתנה.

## דוגמה

```python
# illustrative example
def wait_for_file(path, timeout_s=3600, every_s=60):
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        if Path(path).exists():
            return True
        time.sleep(every_s)
    raise TimeoutError(path)
```

## חלופות

הרצה מונחית אירוע (webhook או הודעה בתור), או הפעלה אוטומטית לפי הגעת קובץ ב-Auto Loader. אם המקור יכול לדחוף אירוע, זה פחות בזבזני מסקר חוזר.

## עלות ומורכבות

צריך להחליט מה קורה בהמתנה ארוכה: להמשיך בלי המקור, להתריע או להיכשל. חיישן שרץ שעות על אשכול יקר מבזבז כסף.

## איפה זה בפרויקט

`src/commissions_pipeline/orchestration/check_sources.py` בודק מה הגיע היום (`check`), רושם ביומן, ומפרסם תוצאה ל-task value כדי שמשימות אחריו יסתעפו. ה-job מגדיר את `check_sources` עם `max_retries: 3`.
