# 0001. Medallion architecture on Delta Lake

- **Status:** Accepted
- **Date:** 2026-12-12 (documents a decision made in the initial scaffold)

## Context
Commission data comes from four independent source systems with known quality
problems (re-extracted duplicates, null premiums, sign errors). Finance needs
numbers that reconcile to the penny, and when a transformation bug is found we
must be able to rebuild history without re-pulling from the sources.

## Options considered
1. **Single transform from source to marts.** Fewest tables, but any bug means
   re-extracting from source systems, and there is no audit trail of what arrived.
2. **Classic warehouse (staging + star schema in a SQL database).** Familiar, but
   couples storage to one engine and does not scale cheaply for raw history.
3. **Medallion (Bronze / Silver / Gold) on Delta Lake.** Raw history is kept
   cheaply as files with ACID guarantees; each layer has one job.

## Decision
Option 3. Bronze lands data as-is with lineage columns, Silver cleans, dedups,
types and gates on data quality, Gold holds business marts that read only Silver.
Delta Lake is the table format in every layer.

## Consequences
- Silver and Gold can be rebuilt from Bronze at any time (replayability).
- Three copies of the data cost storage; acceptable since storage is the cheap part.
- Delta gives time travel and schema enforcement, and is native on Databricks.
- Today every layer is a full overwrite. Moving to incremental processing
  (Auto Loader, MERGE) is planned and will get its own ADR.
