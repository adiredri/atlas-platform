## מה זה

ADLS Gen2 הוא אחסון אובייקטים של Azure (Storage Account) עם הפעלת מרחב שמות היררכי (hierarchical namespace). זה נותן תיקיות אמיתיות, הרשאות ACL לתיקיות ופעולות שינוי שם מהירות, וכתובות מסוג abfss://.

## מתי משתמשים

כמעט תמיד כשבונים Lakehouse על Azure. האחסון עצמו זול, והעלות העיקרית היא פעולות וחישוב.

## דוגמה

```hcl
# infra/terraform/main.tf (shortened)
resource "azurerm_storage_account" "lakehouse" {
  is_hns_enabled = true  # hierarchical namespace = ADLS Gen2
}
```

## חלופות

Amazon S3, Google Cloud Storage, Azure Blob (ללא hierarchical namespace)

## עלות ומורכבות

זול לאחסון, ומחיר נוסף לפעולות קריאה וכתיבה, אחסון קר וארכיון. אבטחה היא העיקר: חשבון אחסון פתוח בטעות הוא כשל נפוץ.

## איפה זה בפרויקט

infra/terraform/main.tf מגדיר חשבון אחסון עם containers לשכבות. התשתית עוד לא הופעלה (שלב 6), ובפועל הפרויקט רץ על Volumes של Unity Catalog.
