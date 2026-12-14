# 0012. Four source systems, four delivery patterns, one contract layer

- **Status:** Accepted
- **Date:** 2026-12-14

## Context
Until now every input was a CSV extract. Real platforms integrate systems that deliver in
very different ways, and most production incidents come from the seams between them:
half-written files, duplicates from at-least-once delivery, events out of order, a source
that silently skips a day, a new field nobody announced. We need sources that behave like
that, and a pattern per delivery style that handles it.

| Source | Pattern | Bronze | Silver |
|---|---|---|---|
| Policy Admin (+ finance) | daily CSV extract | file manifest (ADR 0006) | watermark + MERGE |
| Payments gateway | JSON Lines events, at-least-once | Auto Loader, raw text | parse, dedup, insert-only MERGE, FX-priced |
| Agent CRM | Debezium-style CDC | Auto Loader, raw text | SCD2 ordered by LSN, erasure |
| FX | vendor file + REST API | manifest by file/URL | survivorship by provider priority |

A daily simulator (`sources/simulator.py`) plays the four systems, deterministically by
date, and injects the edge cases listed in its docstring.

## Options considered
1. **One generic ingestion for everything** (e.g. infer schema from JSON into typed
   Bronze). Less code, but a malformed line or a new field fails the whole load, and
   CDC/events need semantics (ordering, idempotency) a generic loader doesn't have.
2. **Auto Loader everywhere.** Native and scalable, but can't run in local tests, and the
   CSV path already has a tested manifest (ADR 0006).
3. **Pattern per delivery style, one contract layer on top** (chosen).

## Decision
- Every delivery is a folder per day ending with a `_SUCCESS` marker written **last**;
  files are written under a hidden temp name and renamed. Consumers ignore a folder
  without its marker (atomic delivery).
- Event and CDC files go through **Auto Loader** (`cloudFiles`, `availableNow`) into
  raw-text Bronze tables. Locally the same code uses Spark's file stream source, so it's
  unit-tested. Parsing happens in Silver against the data contract (ADR 0007).
- Events are immutable: dedup on `event_id`, then an **insert-only MERGE**, so a
  redelivered event is a no-op and the first version is never rewritten.
- CDC is rebuilt into SCD2 **ordered by LSN**, never by arrival. A delete erases PII from
  every historical version (right to erasure). Small enough to rebuild each run; at
  scale, use `create_auto_cdc_flow(sequence_by="lsn", stored_as_scd_type=2)` in Lakeflow.
- Two systems describe the agent (AMS and CRM). Gold applies **survivorship rules per
  attribute** (`agent_golden_record`) and lists every disagreement in
  `agent_master_conflicts` for a data steward, instead of hiding them.
- Cross-system truth is checked, not assumed: `premium_collection_recon` compares what the
  PAS billed with what the gateway collected, only inside the window the feed covers
  (otherwise onboarding a new source floods the report with false NOT_BILLED rows).

## Consequences
- Each new source is a contract YAML + a Bronze pattern + a Silver module; health,
  governance (masks, tags, serving views) and DQ pick it up from the contract.
- Known gap: an erasure removes PII from Silver/Gold, but Bronze keeps the raw CDC text
  with the email. Production needs a Bronze purge (`DELETE` + `VACUUM`) or crypto-shredding
  (encrypt PII per subject, delete the key). Listed for Phase 8.
- The simulator is only deterministic when days are delivered in order (the CRM replays
  its own history); the backfill job enforces `concurrency: 1`.
