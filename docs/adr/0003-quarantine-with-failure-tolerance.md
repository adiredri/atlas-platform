# 0003. Quarantine bad rows, fail the run above a tolerance

- **Status:** Accepted
- **Date:** 2026-12-12

## Context
Some source rows are known to be bad: commission amounts with a flipped sign,
policies with a null premium. Three behaviours are possible for such a row: drop it,
"fix" it, or set it aside. Separately, we must decide when bad rows should stop the
whole pipeline.

The original implementation filtered bad rows out first and *then* ran the
`positive` / `not_null` check on the remaining clean rows. That check could never
fail, so a source bug that corrupted 30% of rows would have been silently
quarantined and payroll would have run on a fraction of the data.

## Options considered
1. **Drop silently.** Simple, but money disappears with no audit trail.
2. **Auto-correct (e.g. flip the sign).** Tempting, but changing financial data
   without confirmation from the source owner is not our call.
3. **Quarantine every bad row and fail on any bad row.** Safe, but a single
   bad row out of millions would block every agent's payment.
4. **Quarantine every bad row, and fail only when the bad share exceeds a threshold.**

## Decision
Option 4. Bad rows go to `silver/_quarantine/<table>`. The check runs on *all*
incoming rows (clean + quarantined) with `max_failure_ratio = 0.02`.

The threshold comes from the observed error rate (about 0.2-0.5% in the source)
with headroom for statistical noise on small batches: a 400-policy test batch
showed 1.25% null premiums by chance, so a 1% limit would cause false alarms.

## Consequences
- A normal trickle of bad rows is quarantined, logged and visible in `_dq_log`.
- A spike (a broken upstream extract) stops the pipeline before payroll.
- The threshold is a business decision: it should be agreed with the finance
  owner and written into the data contract once one exists.
- Quarantined rows need an owner and a re-processing path; that comes with the
  incremental-processing phase.
