# 0004. Databricks Free Edition as the first cloud target

- **Status:** Accepted (implemented in phase 1)
- **Date:** 2026-12-12

## Context
The pipeline is proven locally and in CI, and the Terraform + Asset Bundle code for
Azure validates, but nothing has ever run on Databricks. Azure needs a paid
subscription (a credit card even for the trial). Databricks Free Edition is free,
needs no card, and supports Unity Catalog, serverless jobs, Lakeflow and Asset
Bundles, but it is serverless-only and has usage quotas.

## Options considered
1. **Stay local-only.** Free, but the "cloud" half of the project is unproven.
2. **Azure Databricks via the existing Terraform.** The real enterprise target,
   but costs money and adds account setup before any learning happens.
3. **Databricks Free Edition first, Azure later.**

## Decision
Option 3. Adapt the bundle to serverless compute and Unity Catalog
tables/volumes, deploy from GitHub Actions, and keep the Azure Terraform as the
documented path to a paid environment.

## Consequences
- Fixed job clusters were replaced by serverless environments; the code ships as a
  wheel (`python_wheel_task`), so Spark/Delta are no longer wheel dependencies.
- Tables are Unity Catalog managed tables (`catalog.schema.table`) on Databricks and
  Delta paths locally; `utils/tables.py` picks the mode from the location string.
- Code must avoid APIs unsupported on serverless / Unity Catalog (already done:
  `input_file_name()` replaced by `_metadata.file_path`).
- Free Edition has no SLA and quota limits, so it is a learning/demo
  environment, not something to present as production.
