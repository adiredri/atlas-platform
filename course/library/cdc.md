## מה זה

CDC (Change Data Capture) מעביר רק את השינויים שקרו במערכת מקור: הוספה, עדכון או מחיקה, לפי סדר. אפשר לקרוא אותם מיומן הטרנזקציות של המסד (למשל עם Debezium), או שהמערכת עצמה מייצאת אותם, כמו ה-CRM בפרויקט.

## מתי משתמשים

כשהמקור גדול מדי לטעינה מלאה, כשצריך לדעת על מחיקות, או כשצריך היסטוריה של שינויים (SCD2). טעינה מלאה מתאימה לטבלאות קטנות.

## דוגמה

```yaml
# src/commissions_pipeline/contracts/crm_agent_cdc.yaml (shortened)
name: crm_agent_cdc
primary_key: [agent_id, lsn]
load_type: cdc
columns:
  - {name: op, type: string, required: true}    # create / update / delete / snapshot
  - {name: lsn, type: long, required: true}     # position in the source log: gives the order
  - {name: agent_id, type: string, required: true}
```

## חלופות

טעינה מלאה עם השוואה, timestamp של עדכון אחרון, Delta Change Data Feed, Auto CDC

## עלות ומורכבות

דורש הרשאות ברמת מסד נתונים ותשתית (למשל Kafka), וטיפול בסדר, בכפילויות ובשינויי סכמה. החסכון: הרבה פחות נתונים בכל הרצה, ומחיר: מערכת מורכבת יותר.

## איפה זה בפרויקט

sources/simulator.py מדמה מקור CDC מה-CRM, ו-transformations/dim_agent_crm.py מיישם את השינויים. ADR 0012 מתאר את הקליטה.
