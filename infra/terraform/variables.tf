# קידומת לשמות.
# מה הקובץ: המשתנים של התשתית.
# למה הוא כאן: אותו קוד לכל סביבה, עם ערכים שונים.

variable "project_name" {
  description = "Short name used as a prefix for all resource names"
  type        = string
  default     = "commissions"
}

# עם validation: רק dev, staging או prod.
variable "environment" {
  description = "Deployment environment: dev, staging, or prod"
  type        = string
  validation {
    condition     = contains(["dev", "staging", "prod"], var.environment)
    error_message = "environment must be one of: dev, staging, prod."
  }
}

# אזור הענן.
variable "location" {
  description = "Azure region"
  type        = string
  default     = "eastus2"
}

# כמה עותקים של הנתונים. LRS הזול ביותר.
variable "storage_replication_type" {
  description = "ADLS Gen2 replication (LRS is cheapest — fine for a portfolio project)"
  type        = string
  default     = "LRS"
}

# רמת התוכנית. premium נדרש ל-Unity Catalog.
variable "databricks_sku" {
  description = "premium is required for Unity Catalog / credential passthrough; standard is cheaper for a quick local demo"
  type        = string
  default     = "premium"
}

# תגיות לניהול עלויות.
variable "tags" {
  description = "Common resource tags"
  type        = map(string)
  default = {
    project = "insurance-agent-commissions"
    owner   = "data-engineering"
  }
}
