# ללמוד את הפרויקט ב-VS Code

המדריך מסביר איך לפתוח את הפרויקט בפעם הראשונה, איך להריץ אותו ואיך לקרוא את הקוד.

## 1. פתיחה ראשונה

1. ב-VS Code: **File → Open Folder** ובוחרים את תיקיית הפרויקט.
2. תופיע הצעה להתקין **Recommended Extensions** (תוספים מומלצים). מאשרים.
3. יוצרים **virtual environment** (סביבה וירטואלית, תיקיית ספריות נפרדת לפרויקט):
   `Ctrl+Shift+P` ואז **Python: Create Environment** → **Venv** → Python 3.11. זו הגרסה שה-CI (הבדיקות האוטומטיות) מריץ.
4. `Ctrl+Shift+P` ואז **Tasks: Run Task** → **Install dependencies** (התקנת הספריות).

## 2. כפתורים שימושיים

| מה רוצים | איך |
|---|---|
| להריץ את כל הבדיקות | `Tasks: Run Task` → `Run unit tests`, או סמל המבחנה (Testing) בצד |
| לבדוק סגנון ושגיאות | `Tasks: Run Task` → `Lint (ruff)` |
| להריץ את כל ה-pipeline מקומית | `Tasks: Run Task` → `Run local pipeline` |
| לעצור בתוך הקוד ולבדוק ערכים | לוחצים משמאל למספר השורה (breakpoint, נקודת עצירה) ואז `F5` |

## 3. Spark ב-Windows

הרצת Spark ישירות ב-Windows דורשת Java 17 וקובצי עזר של Hadoop (`winutils`). אם בדיקות ה-Spark נכשלות בגלל זה,
מריצים דרך Docker (קונטיינר, סביבת Linux סגורה), מהטרמינל של VS Code:

```bash
docker compose -f docker/docker-compose.yml run --rm pipeline bash
pytest tests/unit -q
```

הבדיקות שלא צריכות Spark רצות גם בלי זה.

## 4. סדר קריאה מומלץ

1. `src/commissions_pipeline/config.py`: נתיבים וחוקים עסקיים.
2. `src/commissions_pipeline/contracts/`: מה כל מקור אמור לשלוח.
3. `src/commissions_pipeline/sources/`: מאיפה הנתונים מגיעים.
4. `src/commissions_pipeline/ingestion/`: שכבת Bronze (נתונים גולמיים).
5. `src/commissions_pipeline/transformations/`: שכבת Silver (נתונים נקיים).
6. `src/commissions_pipeline/aggregations/`: שכבת Gold (טבלאות עסקיות).
7. `resources/commissions_job.yml`: איך הכול מתוזמן.
8. `tests/unit/`: כל בדיקה מתארת מקרה קצה אחד, וזו דרך טובה להבין את ההתנהגות.

בכל קובץ יש למעלה הסבר בעברית, ומעל כל בלוק משפט שאומר מה הוא עושה ולמה.
