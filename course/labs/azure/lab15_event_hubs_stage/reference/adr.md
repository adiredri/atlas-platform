# 0020. Event Hubs for the payment events (lab 15 reference)

- **Status:** Proposed
- **Date:** 2026-12-15

## Context
The payments gateway delivers a JSON Lines file per day. Finance wants to see failed charges within minutes.
About 67,000 events a day is below one event per second, so volume is not the reason to change.

## Options considered
1. **Keep daily files.** Nothing new to operate, but a failed charge is visible a day late.
2. **Event Hubs with the Kafka endpoint.** Minutes of latency, replay by retention, several independent
   consumers. Costs a namespace to run and monitor, and needs a stable event key.
3. **Self-managed Kafka.** The most control, and the most to operate. Not justified at this volume.

## Decision
Option 2, behind a flag. Bronze keeps its raw-text contract, so Silver does not change. The Databricks identity
gets a receiver role on this one event hub, with no connection string stored anywhere.

## Consequences
- Duplicates are still possible: Silver keeps deduplicating on `event_id` with an insert-only MERGE.
- Revisit when the daily-file latency stops being a business problem, or if the namespace cost passes the value
  of the faster signal.
- Not applied to a subscription yet. The first apply is a separate, reviewed change.
