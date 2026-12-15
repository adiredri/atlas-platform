# מעבדה 15: שלב Event Hubs ב-Azure

**מטרה:** להוסיף ל-Terraform של הפרויקט שלב אירועים, עם הרשאה מינימלית, ולכתוב ADR שמצדיק אותו (או דוחה אותו).

## הקשר בריפו

`infra/terraform/main.tf` מגדיר קבוצת משאבים, חשבון ADLS Gen2, Key Vault וסביבת עבודה של Databricks, עם הרשאה `Storage Blob Data Contributor` לזהות הסביבה.
הוא עבר `terraform validate` ולא הורץ על מנוי. המעבדה **לא משנה** אותו. היא כותבת קובץ נפרד שמניח את אותם `local.name_prefix` ו-`local.tags`.

## מה עושים

1. כתבו `event_hubs.tf` עם ארבעה משאבים: namespace, event hub, consumer group ו-role assignment.
2. הגדירו `sku` שתומך בנקודת קצה של Kafka, `minimum_tls_version`, מספר מחיצות ושמירה בימים, וכתבו בהערה למה בחרתם בהם.
3. תנו לזהות של Databricks את התפקיד `Azure Event Hubs Data Receiver` **על ה-event hub בלבד**, בלי מחרוזת חיבור ובלי מפתח.
4. כתבו `adr.md` לפי `docs/adr/template.md`: הקשר עם מספר (כמה אירועים ביום), לפחות שתי חלופות עם מחיר, החלטה, והשלכות עם "מתי נחזור לשאלה".

## בדיקה

```bash
ATLAS_LAB15_DIR=<התיקייה שלכם> python -m pytest course/labs/azure/lab15_event_hubs_stage/test_lab15.py -q
```

הבדיקות קוראות את **טקסט** הקבצים: משאבים קיימים, אין סוד, התפקיד צר וההיקף שלו הוא ה-event hub, וה-ADR כולל חלופות וקצב. הן לא מריצות Terraform.
שמות הארגומנטים נבדקו מול התיעוד של ספק azurerm רק עבור consumer group. את שאר הארגומנטים, למשל `namespace_id` ב-`azurerm_eventhub`, בודקים מול הגרסה שמקבעים אצלכם.
