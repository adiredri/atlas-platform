## מה זה

תשתית כקוד (infrastructure as code) היא הגדרת שרתים, רשתות והרשאות בקבצים בגרסאות, במקום ללחוץ בקונסולה. מפעילים אותם כדי לייצר, לשנות או להסיר משאבים באופן חוזר ובדוק.

## מתי משתמשים

תמיד כשיש יותר מסביבה אחת או יותר מאדם אחד. הקוד הופך את השינוי לסקירה, ל-pull request ולשחזור.

## דוגמה

```hcl
# illustrative example
resource "azurerm_storage_account" "lake" {
  name                     = "commissionslake"
  resource_group_name      = azurerm_resource_group.main.name
  location                 = var.location
  account_tier             = "Standard"
  account_replication_type = "LRS"
  is_hns_enabled           = true
}
```

## חלופות

Terraform ו-OpenTofu (רב-ענניים), Bicep ו-ARM (Azure), CloudFormation (AWS), Pulumi (שפות תכנות רגילות). Databricks Asset Bundles מגדירים משאבי Databricks בלבד.

## עלות ומורכבות

צריך לנהל את מצב התשתית (state) בבטחה, לטפל בסטיות כשמישהו משנה ידנית, ולהגן על הרשאות הפריסה.

## איפה זה בפרויקט

`infra/terraform/` (קבצי `main.tf`, `variables.tf`, `providers.tf` ו-`outputs.tf`) ו-`infra/terraform/environments/*.tfvars.example`. הפריסה רצה ב-`.github/workflows/cd-infra.yml`.
