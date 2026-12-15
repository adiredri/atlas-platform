## מה זה

CI/CD הוא אוטומציה של בדיקה ופריסה. אינטגרציה רציפה (CI) מריצה בדיקות על כל שינוי. מסירה או פריסה רציפה (CD) מפרסמת אוטומטית גרסה שעברה אותן לסביבה הבאה.

## מתי משתמשים

תמיד בצוות. בנתונים הוא חיוני במיוחד, כי שינוי קטן בקוד טרנספורמציה יכול לשבש מספרים כספיים בלי שאף אחד ישים לב.

## דוגמה

```yaml
# illustrative example
on:
  pull_request:
  push:
    branches: [main]
jobs:
  test:
    steps:
      - uses: actions/checkout@v4
      - run: pytest -q
```

## חלופות

GitHub Actions, GitLab CI, Azure DevOps Pipelines, Jenkins. הבחירה נקבעת לפי המקום שבו הקוד גר ולפי תחזוקת ה-runners.

## עלות ומורכבות

דורש תחזוקת הצינור עצמו, ניהול סודות והרשאות (עדיף OIDC במקום סוד קבוע), וזמני ריצה סבירים כדי שאנשים לא יעקפו אותו.

## איפה זה בפרויקט

`.github/workflows/ci.yml` מריץ בדיקות ובדיקת עשן, `cd-databricks.yml` פורס את ה-bundle ל-Databricks, ו-`cd-infra.yml` מריץ Terraform עם התחברות OIDC ל-Azure, בלי סוד שמור. ההחלטה ב-ADR 0005.
