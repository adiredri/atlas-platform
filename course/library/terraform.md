## מה זה

Terraform מגדיר תשתית בקבצי HCL. הפקודה plan מראה מה ישתנה, ו-apply מבצעת. הוא שומר state של מה שנוצר ומשתמש ב-providers לכל ספק ענן. ב-2023 הרישיון שונה ל-BSL, ובתגובה נוצר OpenTofu תחת קרן לינוקס.

## מתי משתמשים

כשרוצים תשתית ענן שניתנת לשחזור ול-review. בפרויקט עם פלטפורמה מנוהלת בלבד, Asset Bundles מספיקים.

## דוגמה

```hcl
# infra/terraform/main.tf (shortened)
resource "azurerm_resource_group" "this" {
  name     = "rg-${local.name_prefix}"
  location = var.location
}
```

## חלופות

OpenTofu, Pulumi, Bicep (Azure), CloudFormation (AWS), Databricks Asset Bundles

## עלות ומורכבות

צריך לנהל state בצורה בטוחה (backend מרוחק, נעילה), וליצור סביבות נפרדות. שגיאה ב-apply יכולה להשמיד משאבים, ולכן plan נבדק ב-review.

## איפה זה בפרויקט

infra/terraform/: ADLS, Key Vault ו-Databricks workspace לשלב 6 (Azure מלא), עם dev.tfvars.example ו-prod.tfvars.example. עוד לא הופעל.
