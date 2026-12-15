#!/usr/bin/env bash
# Regenerates the typed schema used by the site. Needs the local stack (`supabase start`) or SUPABASE_PROJECT_ID + a token.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p ../site/src/platform
supabase gen types typescript --local --schema public > ../site/src/platform/database.types.ts
echo "wrote site/src/platform/database.types.ts"
