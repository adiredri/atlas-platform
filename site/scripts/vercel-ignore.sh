#!/usr/bin/env bash
# Vercel "ignore build step" (vercel.json ignoreCommand). Exit 0 = skip the build, exit 1 = build.
#
# Deploys are metered, so a build runs only for a commit on main whose message contains the deploy tag
# (the word deploy in square brackets), for example a squash-merge title that ends with it. Every other push,
# pull request preview and branch is skipped. Redeploys started from the Vercel dashboard or the Vercel MCP
# are not git pushes and are not affected by this script.
set -u
tag='[deploy]'
if [ "${VERCEL_GIT_COMMIT_REF:-}" = "main" ] && [[ "${VERCEL_GIT_COMMIT_MESSAGE:-}" == *"$tag"* ]]; then
  echo "ignore-build: main commit carries the deploy tag, building"
  exit 1
fi
echo "ignore-build: skipped (needs a commit on main whose message has the deploy tag; ref=${VERCEL_GIT_COMMIT_REF:-none})"
exit 0
