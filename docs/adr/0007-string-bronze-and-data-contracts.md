# 0007. Bronze stores strings; Silver types against data contracts

- **Status:** Accepted
- **Date:** 2026-12-12

## Context
Bronze used CSV `inferSchema`. Inference changes with the data: a file whose amounts happen
to be whole numbers infers `int`, the next `double`, and the append fails or silently
changes types. Types and required columns were implicit, spread across transformations.

## Decision
- Bronze lands **every column as STRING**: a faithful copy of what the source sent.
- Each source has a YAML **data contract** (`src/commissions_pipeline/contracts/`): owner,
  primary key, load type, freshness SLA, columns with type, required flag and PII class.
- Silver conforms Bronze to the contract: casts types (unparseable values become NULL and
  fail not-null checks), adds missing optional columns, and reports drift:
  missing required column = error (stop), unexpected new column = warning (log, continue).
- CI tests that every source has a contract and that the generator honours it.

## Consequences
- Type problems surface in one place, Silver, with a clear DQ log entry.
- A new source column never breaks ingestion; it waits in Bronze until the contract is
  updated deliberately.
- The same contract drives governance (PII masks, phase 4).
