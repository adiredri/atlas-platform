# 0005. How CI/CD authenticates to Databricks

- **Status:** Accepted
- **Date:** 2026-12-12

## Context
GitHub Actions must deploy the bundle. Options differ in how much secret material lives
in GitHub and how much setup they need.

## Options considered
1. **Personal access token (PAT) in a GitHub Environment secret.** Works everywhere,
   including Free Edition; but it is a long-lived secret tied to a human user.
2. **Service principal + OAuth secret.** Not tied to a person, still a stored secret.
3. **Service principal + GitHub OIDC workload identity federation.** No stored secret at
   all: GitHub issues a short-lived token per run that Databricks trusts. Most setup.

## Decision
- `dev` (Free Edition, single learner): option 1, scoped to the `dev` GitHub Environment,
  90-day expiry.
- `prod`: jobs run as a service principal (`run_as` in `databricks.yml`); deploy auth
  should move to option 3 when a paid workspace exists. Azure infra already uses OIDC.

## Consequences
- Fast start, but the dev token must be rotated and is only as safe as the GitHub account.
- In an interview, the expected answer is option 3 for anything shared, with option 1
  named explicitly as a sandbox shortcut. That trade-off is written down here.
