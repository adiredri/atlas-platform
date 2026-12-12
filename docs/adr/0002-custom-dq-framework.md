# 0002. Custom lightweight data-quality framework

- **Status:** Accepted, to be revisited when Silver moves to Lakeflow Declarative Pipelines
- **Date:** 2026-12-12 (documents a decision made in the initial scaffold)

## Context
Silver must stop bad data from reaching payroll, record every check result for
trend monitoring, and run identically in local pytest, Docker, CI and Databricks.

## Options considered
1. **Great Expectations / Soda.** Rich and well known, but heavy dependencies and
   config for ~20 checks, and a second abstraction to learn alongside Spark.
2. **Lakeflow Declarative Pipelines expectations (formerly DLT).** Native and
   integrated with the pipeline UI, but only runs inside Databricks, so it can't be
   unit-tested locally or run in GitHub Actions without a workspace.
3. **~100 lines of Python:** a `Check` is a named predicate returning the failing rows.

## Decision
Option 3. `dq/expectations.py` provides `not_null`, `unique`, `positive`, `in_set`,
a severity (`error` stops the run, `warn` only logs) and a `max_failure_ratio`
tolerance (see ADR 0003). Every result is appended to `silver/_dq_log`.

## Consequences
- Zero dependencies, fully unit-testable, same behaviour everywhere.
- Each check costs a Spark action (`count()`); fine at this scale, would need
  batching (one aggregation pass for all checks) at billions of rows.
- No built-in profiling, docs site or anomaly detection. When the Lakeflow phase
  starts, compare the two approaches and write a superseding ADR if we switch.
