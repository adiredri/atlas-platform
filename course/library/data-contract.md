## מה זה

חוזה נתונים הוא הסכם כתוב בין מי שמייצר נתונים למי שצורך אותם: אילו עמודות, באילו טיפוסים, מי הבעלים, באיזו תדירות מתעדכן, ומה רגיש. הוא נכתב כקובץ שאפשר לבדוק אוטומטית, ולכן שינוי לא מתוכנן במקור נתפס מיד.

## מתי משתמשים

כשיש יותר ממקור אחד או יותר מצוות אחד, ובמיוחד כשהמקור מחוץ לשליטתך. בפרויקט קטן אפשר להתחיל מהסכמה בלבד.

## דוגמה

```yaml
# src/commissions_pipeline/contracts/payments.yaml (shortened)
name: payments
owner: finance-system
primary_key: [payment_id]
load_type: incremental
freshness_sla_hours: 840
columns:
  - {name: payment_id, type: string, required: true}
  - {name: net_payment_amount, type: double, required: true}
```

## חלופות

כלי schema registry (Avro), בדיקות dbt, Great Expectations, סטנדרט Open Data Contract

## עלות ומורכבות

כתיבה ראשונית פשוטה, אבל קשה לשמור על משמעת: חוזה שלא נבדק ב-CI נעלם. צריך גם תהליך לשינויים (גרסאות, הודעה מראש) ולא רק קבצים.

## איפה זה בפרויקט

contracts/*.yaml ו-contracts/contract.py (load_contract, drift_report, conform). ADR 0007 מסביר למה Bronze כולו מחרוזות.
