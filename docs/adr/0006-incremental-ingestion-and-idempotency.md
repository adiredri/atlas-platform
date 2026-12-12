# 0006. Incremental ingestion and idempotent Silver

- **Status:** Accepted
- **Date:** 2026-12-12

## Context
The pipeline rebuilt every table from every file on every run. That hides bugs that only
appear incrementally (duplicates across runs, corrections, late data) and doesn't scale.

## Options considered
1. **Full rebuild every run.** Simple and always consistent, cost grows with history.
2. **Auto Loader (`cloudFiles`) into Bronze + streaming tables.** The Databricks-native
   answer: file tracking in a checkpoint, schema inference/evolution, `_rescued_data`.
   Can't run outside Databricks, so it can't be unit-tested locally or in CI.
3. **Explicit file manifest into Bronze + watermark/MERGE into Silver.**

## Decision
Option 3, deliberately, so every mechanism is visible, testable and explainable:
- Bronze keeps an `_ingest_log` manifest and appends only unseen files (`--reprocess` rebuilds).
- Silver reads Bronze rows newer than its `_bronze_ingested_at` watermark, dedups by
  primary key (latest ingested wins), and MERGEs with a "only if newer" guard.
- `--full-refresh` rebuilds Silver from all of Bronze (bug fixes, backfills).
- Gold is fully recomputed each run: the marts are small and recomputing avoids a whole
  class of incremental-aggregation bugs. Revisit when Gold gets expensive.

## Consequences
- Re-running any step is a no-op; replaying old data can't roll records back.
- The manifest is a single table: two concurrent Bronze runs could double-ingest a file,
  so the job runs with `max_concurrent_runs: 1`.
- At production scale, swap the manifest for Auto Loader (same semantics, plus file
  notification mode for millions of files). The Lakeflow pipeline in phase 3 does this.
