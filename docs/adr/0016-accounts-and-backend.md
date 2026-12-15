# 0016. Accounts and backend for the Data Atlas site: Supabase, username-only auth, RLS, event-log progress

- **Status:** Accepted
- **Date:** 2026-12-15

## Context
The Data Atlas course site (`site/`) is public on Vercel and used by Adir and a few friends. It needs accounts, progress that
follows a user across devices, and a friends-only social layer (compare, challenges, discussion, chat). There is no email
verification on purpose: this is a small private system. The data layer must be real SQL with security enforced in the
database, not only in the UI, because the anon key ships in the browser bundle.

## Options considered
1. **Firebase / Firestore.** Quick, but security rules are a second language, relational questions (compare two users, weak
   spots, leaderboards) are awkward, and it teaches nothing about the OLTP side of data engineering.
2. **Own API on Vercel + Postgres (Neon/Vercel Postgres).** Full control, but we would write and operate auth, sessions,
   realtime and authorization ourselves.
3. **Supabase** (chosen): Postgres with row-level security, GoTrue auth, Realtime and Edge Functions in one free project, and
   every schema change is a reviewed SQL migration.

## Decision
**Platform.** A new Supabase project `data-atlas` (org `opsgiqhmoxesvsoleeap`, eu-central-1, free plan), separate from MyBiz.
Schema changes ship only as migrations in `backend/supabase/migrations/`.

**Username-only auth.** GoTrue needs an email, so every account gets a *synthetic, random* alias
`<24 hex>@users.data-atlas.invalid`, created with the admin API (`email_confirm: true`) by the `signup` Edge Function. The alias is
stored in a private table and never shown. Deviation from the first plan, which derived the alias from the username: a guessable
alias lets anyone call GoTrue directly and bypass the lockout, so the alias is random and the client logs in through the `login`
function, which owns the lockout (10 failures per username, then 15 minutes; 30 per address).
- Signup needs an **invite code**; codes are single or multi use, can expire, can be reserved for a username (Adir's admin code is
  reserved for `adir` and grants admin). Signup is rate limited per address.
- GoTrue's public `/signup` stays closed: a database trigger on `auth.users` rejects any user that lacks a valid **one-time signup
  ticket** (random, bound to the username, valid two minutes, minted only by `svc_issue_signup_ticket` for the service role and
  carried in `user_metadata`). An `app_metadata` flag was the first idea, but GoTrue writes `app_metadata` in a separate UPDATE
  after the INSERT, so the trigger never sees it; the end-to-end test in CI caught this.
- A **one-time recovery code** (98 bits, shown once, stored as SHA-256) replaces email reset. `recover` sets a new password and
  issues a new code. The admin can reset a password through `admin-reset`.
- Limits we accept: no email means no automatic reset for someone who loses both password and recovery code (the admin resets it);
  direct calls to GoTrue with a guessed alias are infeasible, but GoTrue's own rate limit is the only brake if the alias leaked.

**Authorization is RLS, deny by default.** `anon` has no table privileges at all. `authenticated` gets column-level grants (for
example a user may change `display_name` but not `username`, and may insert events but not choose `user_id`). Visibility is three
tiers driven by the owner's `privacy` setting and an accepted friendship:
public profile fields (every member) < `summary` (totals, weekly pace, skill levels, milestone feed) < `all` (per-lesson and
per-problem state, weak spots). Raw events, SRS cards, notes and bookmarks are never shared. Discussion under a lesson is visible
to the author and the author's friends; chat is visible to its two members; a challenge solution opens only after both finished.
Helper functions live in a non-exposed `private` schema. Functions meant for the server (`svc_*`) are executable by
`service_role` only. A pgTAP suite proves each of these rules and runs in CI.

**Progress is an event log.** The client appends `progress_events` (idempotent by `client_event_id`, append-only, clock clamped).
A trigger derives `progress_summary`, `weekly_stats`, `lesson_state`, `attempts`, `srs_cards` (Leitner, 5 boxes), `skill_mastery`,
`weak_spots` (closes after 3 correct answers on different days) and `activity_feed`, the same Bronze to Silver/Gold shape as the
lakehouse in this repo. The offline queue in `localStorage` replays through `record_events`, which tolerates one bad event
without losing the others, so anonymous progress is merged into the account after signup.

## Consequences
- Easier: every other workstream gets typed tables and a few RPCs, and cannot leak data by forgetting a check in the UI.
- Harder: derivation logic lives in SQL; changing a point value or mastery threshold is a migration. A backfill is a replay of
  `progress_events` (they are never deleted), which is the point of keeping the log.
- Revisit: moving `login` behind GoTrue's password-verification hook if the project upgrades to a plan that offers it; Storage
  for avatar uploads (24 preset avatars for now); a scheduled job for the weekly challenge (created by an admin for now);
  pausing risk is handled by the daily keepalive workflow, and the free project has no point-in-time backups.
