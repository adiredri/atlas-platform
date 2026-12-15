# Backend of the Data Atlas site (Supabase)

Hosted project: **data-atlas**, ref `osbugkcgmjrcieovfcvw`, `https://osbugkcgmjrcieovfcvw.supabase.co`, org `opsgiqhmoxesvsoleeap`, eu-central-1.
It is separate from the MyBiz project `mywfwzdrlbpxeheszasd`, which no one here may touch.

```
backend/
  supabase/
    config.toml                 local stack (CI) and function settings
    migrations/                 the only way the schema changes
    functions/                  Edge Functions (Deno): signup, login, recover, admin-reset, admin-invites, gap-admin
      _shared/                  http.ts (CORS, errors, rate-limit helpers), rules.ts (pure, unit tested)
    tests/database/*.sql        pgTAP: RLS, privacy tiers, progress engine, signup guard
    tests/functions/            rules.test.ts (unit), e2e.test.ts (against the local stack)
  scripts/gen-types.sh          regenerates site/src/platform/database.types.ts from a local stack
```
Everything about the data model, who can read what, and how to write a new migration is in [`SCHEMA.md`](SCHEMA.md).
The reasoning is in `docs/adr/0016-accounts-and-backend.md`.

## Run the tests locally
Needs Docker, the Supabase CLI and Deno.
```bash
cd backend
supabase start -x studio,imgproxy,vector,logflare
supabase test db                                   # pgTAP
supabase functions serve &                         # then:
eval "$(supabase status -o env | sed 's/^/export /')"
deno test -A supabase/tests/functions/             # unit + e2e
```
CI (`.github/workflows/backend.yml`) does the same on every change under `backend/**`.

## Changing the database
1. Add `supabase/migrations/<timestamp>_<name>.sql`. Enable RLS on every new table, `revoke all ... from anon, authenticated`,
   then grant only the columns and operations clients need. Revoke `execute` on every new function from `public, anon`.
2. Add pgTAP cases to `tests/database/` (a stranger cannot read it; a friend reads only what privacy allows).
3. Merge the PR, then apply the same SQL to the hosted project with the Supabase MCP `apply_migration` (or `supabase db push`).
4. Regenerate types with `scripts/gen-types.sh` when tables change.

## Deploying Edge Functions
`supabase functions deploy <name> --project-ref osbugkcgmjrcieovfcvw` (needs `SUPABASE_ACCESS_TOKEN`), or the Supabase MCP
`deploy_edge_function` with the function files plus `_shared/`. `signup`, `login` and `recover` are public (`verify_jwt` off, protected
by invite codes and rate limits); the `admin-*` functions and `gap-admin` require a valid admin JWT.

## Keepalive
`.github/workflows/supabase-keepalive.yml` calls the public `ping()` function daily so the free project never pauses after 7 idle days.
