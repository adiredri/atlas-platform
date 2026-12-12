# 0010. PII and row-level security through governed serving views

- **Status:** Accepted
- **Date:** 2026-12-12

## Context
Agent names, emails, license numbers and customer ids are PII. Agency managers must only
see their own agencies. Unity Catalog offers two mechanisms:

1. **Table-level row filters and column masks** (`ALTER TABLE ... SET MASK / ROW FILTER`,
   or ABAC policies driven by tags). Enforced everywhere the table is read.
2. **Dynamic views**: a view that applies `is_account_group_member()` logic in SQL.

## Options considered
- Table-level policies are the modern default and leave no unprotected path. But on
  protected tables, Delta Lake APIs (our `DeltaTable.merge`) aren't supported, MERGE is
  restricted, time travel is unavailable, and clones fail. Our Silver relies on MERGE and
  recovery relies on time travel.
- Views keep the pipeline unconstrained, but the protection only holds if consumers can't
  read the underlying tables, so grants must be right.

## Decision
Serving views in `commissions_serving`, **generated from the data contracts**:
- every published Silver/Gold table gets a view; PII columns pass through mask functions
  (clear text only for `pii_readers`), including derived PII like Gold `agent_name`;
- agency-level Gold views filter rows through `agency_access` (group -> agency), so
  granting a manager access is an INSERT, not a code change;
- analysts are granted the serving schema only; physical schemas are engineer-only;
- PII class, owner and SLA are UC tags on the physical tables, for discovery and audit.

## Consequences
- Masks can't be forgotten for a new PII column: adding `pii:` to the contract is enough,
  and a test fails if a contract PII column isn't masked.
- Engineers can still read raw PII in Bronze/Silver. In a regulated setting, move to
  table-level ABAC policies once the write path uses SQL MERGE, or tokenise PII in Bronze.
- Right to be forgotten: deleting a person means `DELETE` in every layer plus `VACUUM`
  (Delta keeps old files for time travel), and the landing files. Keeping PII in few
  columns, all tagged, is what makes that request answerable.
