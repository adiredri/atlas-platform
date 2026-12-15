## מה זה

Asset Bundle הוא קובץ databricks.yml ותיקיית resources שמגדירים את כל מה שהפרויקט צריך ב-Databricks: jobs, pipelines, schemas ונתיבים. שלוש פקודות מרכזיות: validate, deploy ו-run, עם targets נפרדים (dev, prod).

## מתי משתמשים

בכל פרויקט Databricks שאינו חד-פעמי. כך שמים את התשתית ב-Git, עוברים review ומפעילים אותה מ-CI.

## דוגמה

```yaml
# databricks.yml (shortened)
bundle:
  name: commissions_pipeline
include:
  - resources/*.yml
targets:
  dev: {...}
```

## חלופות

Terraform עם ספק Databricks, ממשק גרפי (לא מומלץ בייצור), dbx (הוחלף)

## עלות ומורכבות

פשוט להתחיל וקל לקרוא. הקשיים: ניהול הרשאות לסביבות, וגרסאות של CLI ושל ה-wheel (ADR 0011).

## איפה זה בפרויקט

databricks.yml, resources/*.yml ו-.github/workflows/cd-databricks.yml שמריץ deploy. ADR 0005 מסביר את ההזדהות.
