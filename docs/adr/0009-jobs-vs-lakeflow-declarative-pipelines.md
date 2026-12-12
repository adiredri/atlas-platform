# 0009. Keep the hand-written job as primary; add a Lakeflow Declarative Pipeline beside it

- **Status:** Accepted
- **Date:** 2026-12-12

## Context
Lakeflow Declarative Pipelines (LDP, formerly Delta Live Tables) let you *declare* tables,
expectations and CDC flows; Databricks handles ordering, checkpoints, retries, schema
evolution and data-quality metrics. Our job pipeline implements those mechanisms by hand.

## Options considered
1. **Job only (PySpark + Delta).** Portable (runs on a laptop, in CI, any Spark), every
   mechanism visible and unit-tested. More code to own.
2. **LDP only.** Far less code; Auto Loader, AUTO CDC and expectations out of the box;
   lineage and DQ metrics in the UI. Databricks-only: can't run or unit-test locally, and
   behaviour (e.g. retry, full refresh semantics) is the platform's, not ours.
3. **Both, sharing business logic.** Contracts, `conform()`, dim and Gold transforms live
   in the package; the pipeline file only declares Databricks-native plumbing.

## Decision
Option 3. The job stays the primary, tested path. `pipelines/commissions_ldp.py` publishes
the same model into `commissions_ldp` for comparison, importing the package's logic.

| Concern | Job | LDP |
|---|---|---|
| Incremental files | manifest table | Auto Loader checkpoint |
| Dedup / corrections / out of order | watermark + MERGE only-if-newer | `create_auto_cdc_flow(sequence_by=...)` |
| DQ | `run_checks` + `dq_log` | `@expect*` + event log |
| Testing | pytest, local Spark | definition test with a stub; real runs only in a workspace |
| Cost model | serverless job compute | serverless pipeline compute (DLT pricing tier) |

## Consequences
- Two implementations can drift. The definition test checks that the LDP declares the same
  tables with the contract's primary keys; Gold logic is shared, not copied.
- In a real team, pick one per domain. Rule of thumb: LDP when the team is Databricks-only
  and values speed of delivery; hand-written jobs when portability, unusual merge logic or
  deep unit testing matter more.
- `agent_leaderboard` is job-only: it calls `collect()`, which pipeline datasets must not do.
