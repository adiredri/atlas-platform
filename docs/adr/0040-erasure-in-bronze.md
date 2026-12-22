# 0040. Right to erasure reaches Bronze: redact the raw line, then purge history

- **Status:** Accepted
- **Date:** 2026-12-22

## Context
A CRM delete is an erasure request (GDPR art. 17). Silver already nulls the agent's email and phone in every version
(ADR 0012), but Bronze keeps the raw CDC line, and Delta keeps replaced files for time travel. ADR 0012 listed this as a
known gap. ADR 0007 wants Bronze to be a faithful, replayable copy, which conflicts with erasure.

## Options considered
1. **Delete the erased agent's Bronze lines.** Simple, but Silver is rebuilt from Bronze, so the history and the delete
   event itself would disappear, and the agent would look as if they never existed.
2. **Redact in place** (null only `email` and `phone` inside the JSON), then purge old files. Keeps the history, the order
   of events and any unknown fields; Bronze is no longer byte-for-byte for erased agents.
3. **Crypto-shredding:** encrypt PII per person at ingestion and delete the key on request. Reaches every copy, backups
   included, but needs key management and decryption on every read.
4. **Retention only:** expire Bronze after N days. Loses the ability to rebuild Silver from the start.

## Decision
Option 2. `governance/erasure.py` runs as part of building `dim_agent_crm`: it redacts the raw lines of erased agents,
rewrites deletion-vector files (`REORG TABLE ... APPLY (PURGE)`) and runs `VACUUM` on Bronze and on `dim_agent_crm`.
It is idempotent and runs on every pipeline run while erased agents exist, so a late event that carries PII is redacted too.

## Consequences
- The old bytes are physically removed once the 7-day `VACUUM` retention passes, inside GDPR's one month.
- Time travel on these two tables cannot bring the erased values back after that.
- **Still open:** the delivered files in the landing volume keep the original text. A real platform would expire landing
  files by a retention policy. The agent's AMS record (name, email) belongs to another system with its own legal basis
  and is not touched.
- Revisit with option 3 if PII appears in many more tables or in backups outside Delta.
