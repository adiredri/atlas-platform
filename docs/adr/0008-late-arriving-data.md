# 0008. Late-arriving commission data becomes an adjustment, not a restatement

- **Status:** Accepted
- **Date:** 2026-12-12

## Context
About 1-2% of commission transactions reach us one or two months after their pay period.
Finance pays a few days after month end on what had arrived, so a late row is missing from
that period's payment and shows up as a reconciliation break.

## Options considered
1. **Assign it to the month it arrived.** Payroll is right, but history is wrong: the
   transaction's real date and pay period are lost.
2. **Restate the original period.** History is right, but the mart now disagrees with a
   payment that already went out, and every past report can change under people's feet.
3. **Keep the true pay period, and track the late amount as an adjustment.**

## Decision
Option 3. Silver keeps the true `pay_period` and records `landed_month` (from the landing
path). Gold `late_adjustments` lists each late row with the amount owed and the period it
will be paid in. `reconciliation_report` marks a gap that equals the late amount as
`LATE_ARRIVAL` (explained) rather than `BREAK` (needs investigation).

## Consequences
- Finance sees real breaks only; explained gaps have a paper trail.
- "Late" is relative to the payment run; if payment timing rules change, the definition
  must change with them (owned by finance, belongs in the payments contract).
