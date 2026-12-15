## מה זה

GitHub Actions מריץ workflows שמוגדרים בקבצי YAML בתיקייה .github/workflows, בתגובה לאירועים (push, pull_request, תזמון). כל workflow מורכב מ-jobs ו-steps שרצים על runners.

## מתי משתמשים

לכל פרויקט שעל GitHub: בדיקות, lint, בנייה ופריסה אוטומטית. סודות נשמרים ב-GitHub Secrets ולא בקוד.

## דוגמה

```yaml
# .github/workflows/ci.yml (concept)
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: pytest tests/unit
```

## חלופות

Azure DevOps Pipelines, GitLab CI, Jenkins, CircleCI

## עלות ומורכבות

חינמי לריפו ציבורי ולמכסה מוגבלת בפרטי. בעיות נפוצות: סודות בלוגים, תלות ב-actions של צד שלישי שלא מקובעות לגרסה.

## איפה זה בפרויקט

.github/workflows/ci.yml ו-cd-databricks.yml: בדיקות ו-lint בכל PR, ופריסה ל-Databricks אחרי מיזוג. ADR 0005 מתאר את ההזדהות.
