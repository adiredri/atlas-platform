# 0014. FX rates: two providers, survivorship, as-of join, fail on stale

- **Status:** Accepted
- **Date:** 2026-12-14

## Context
Premiums are collected in EUR, GBP and ILS, reported in USD. A wrong or missing rate
silently corrupts every non-USD number, and rates don't exist for weekends.

## Options considered
1. **One provider, exact-date join.** Weekend collections get no rate; a provider outage
   stops the business.
2. **Carry forward by writing synthetic rows for every missing day.** Easy joins, but it
   invents data and hides how stale a rate really was.
3. **Two providers + priority + as-of join + staleness gate** (chosen).

## Decision
- Primary: treasury vendor file (the rate finance books with). Secondary: the public ECB
  API (Frankfurter), called with a timeout and exponential backoff with jitter; 429/5xx
  are retried, other 4xx fail fast. An API failure is logged, not fatal.
- Silver `fx_rates_daily` keeps one rate per day and currency: vendor wins, API fills
  gaps; when both exist, their divergence is a warn-level DQ check (> 2%).
- Facts join **as of** their date (latest rate on or before it) and store the rate, its
  date, provider and age on the row, so every USD figure is reproducible.
- `ingest_fx_rates` fails if the newest usable rate is older than 5 days.
- The vendor's first delivery includes 30 days of history (onboarding), so the first run
  works even on a weekend.

## Consequences
- A collection is priced with the rate known when it was processed. If a rate is later
  corrected, existing rows keep the old one (stable, auditable numbers); a restatement
  is a deliberate `--full-refresh`, not a side effect.
- The simulated vendor rates are close to, but not the same as, real ECB rates, so the
  divergence warning will fire in dev. That's the check doing its job.
