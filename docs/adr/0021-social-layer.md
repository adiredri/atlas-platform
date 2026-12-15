# 0021. The social layer is friends-only, enforced by RLS, with the server's clock deciding races

- **Status:** Accepted
- **Date:** 2026-12-15

## Context
Accounts exist so each learner has memory and a resume point. Friends are optional. The site needs comparison, challenges,
discussion and chat, on free tiers only, with no admin screens and no paid APIs.

## Options considered
1. **Own server for chat and races.** Full control, but it costs money and needs operating. Rejected.
2. **Supabase tables + RLS + Realtime, logic in the browser.** Free and already live. Races trust each player's clock. Partly chosen.
3. **Option 2 plus a server clock in triggers.** Chosen.

## Decision
- Everything is friends-only through the RLS and privacy tiers that already exist (`private.can_view`); the client adds no checks
  of its own. All text is rendered as text, with length limits and a rate limit on the server.
- Races: triggers stamp `started_at` ("ready") and `finished_at` with `clock_timestamp()`; `started_at` is set once and a finished
  entry is final. The start is the later "ready" plus a 5 s countdown, and clients correct their clock with `server_now()`.
- Weekly challenge: no admin. `ensure_weekly_challenge(problem)` creates the week's row once (unique index on `week_start`); the
  client picks the problem from the group's most common open weak spot.
- Comparison, insights and the leaderboard are pure functions in `site/src/features/social/lib/` with rule-based Hebrew text (no AI).
- The lesson and the arena stay independent of the social code: the arena only emits an `atlas:submit` window event, and the
  social overlay listens to it.

## Consequences
- Free: Realtime and RLS only. A cheater can still submit a solution they copied, but not fake their time or rewrite a result.
- The only manual step is the migration, applied to the hosted project with the Supabase tools and in CI by `backend.yml`.
- Race and chat quality depend on Realtime free-tier limits.
