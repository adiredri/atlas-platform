## מה זה

ADF הוא שירות מנוהל של Azure להעתקת נתונים ותזמור. בונים pipelines מ-activities (העתקה, הרצת notebook, תנאי), עם linked services לחיבור למקורות ו-integration runtime שמבצע את ההעתקה.

## מתי משתמשים

ארגון על Azure שצריך להעתיק נתונים ממקורות רבים (כולל מקומיים) ולתזמר. לתזמור פנימי ב-Databricks, Lakeflow Jobs פשוט יותר.

## דוגמה

```json
// illustrative: ADF pipelines are JSON behind the visual editor
{ "name": "copy_pas_to_lake",
  "activities": [{ "type": "Copy", "inputs": [..], "outputs": [..] }] }
```

## חלופות

Lakeflow Jobs, Apache Airflow, Fivetran, Microsoft Fabric Data Factory

## עלות ומורכבות

בונים בממשק גרפי, מה שנוח להתחלה אבל קשה ל-code review. עלות לפי הרצות ו-activities. ב-Fabric יש גרסה משלו של Data Factory.

## איפה זה בפרויקט

לא בשימוש בפרויקט. הקורס מציג איך אותו pipeline היה נראה ב-ADF.
