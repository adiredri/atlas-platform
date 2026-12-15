## מה זה

Git שומר את כל ההיסטוריה של הקבצים כ-commits, ומאפשר לעבוד במקביל על ענפים (branches) ולמזג ביניהם. כל מפתח מחזיק עותק מלא של ההיסטוריה, וה-remote (GitHub) הוא מקום השיתוף.

## מתי משתמשים

תמיד, כולל לקוד נתונים, SQL, הגדרות ותיעוד. כל שינוי בפרויקט עובר Pull Request ובדיקות CI.

## דוגמה

```bash
git switch -c fix/chargeback-sign
git add -p && git commit -m "Fix chargeback sign"
git push -u origin fix/chargeback-sign
```

## חלופות

Mercurial (נדיר), בקרת גרסאות במחברות (לא מומלץ)

## עלות ומורכבות

חינמי. העקומה: מיזוגים, rebase, וניהול סודות (לא לשמור טוקנים ב-commits).

## איפה זה בפרויקט

כל הריפו. ההיסטוריה של PR 1 עד 10 מראה את הפרויקט כפי שנבנה.
