# Architecture Decision Records

An ADR is a short note that records one significant decision: the context, the
options considered, what was chosen, and the trade-offs accepted. They are
never edited after acceptance; a changed decision gets a new ADR that
supersedes the old one, so the history of *why* stays readable.

| # | Decision | Status |
|---|---|---|
| [0001](0001-medallion-architecture-on-delta.md) | Medallion architecture on Delta Lake | Accepted |
| [0002](0002-custom-dq-framework.md) | Custom lightweight data-quality framework | Accepted (revisit in Lakeflow phase) |
| [0003](0003-quarantine-with-failure-tolerance.md) | Quarantine bad rows, fail above a tolerance | Accepted |
| [0004](0004-databricks-free-edition-as-first-cloud-target.md) | Databricks Free Edition as first cloud target | Accepted |
| [0005](0005-databricks-ci-auth.md) | CI/CD auth to Databricks: PAT for dev, SP + OIDC for prod | Accepted |
| [0006](0006-incremental-ingestion-and-idempotency.md) | Incremental ingestion (manifest + watermark + MERGE) | Accepted |
| [0007](0007-string-bronze-and-data-contracts.md) | String Bronze, typed Silver via data contracts | Accepted |
| [0008](0008-late-arriving-data.md) | Late-arriving data as adjustments, not restatements | Accepted |
| [0009](0009-jobs-vs-lakeflow-declarative-pipelines.md) | Job as primary, Lakeflow pipeline alongside | Accepted |
| [0010](0010-governance-serving-views.md) | PII masking and row-level security via generated serving views | Accepted |
| [0011](0011-runtime-provided-dependencies.md) | No lower bounds on runtime-provided compiled libraries (numpy/pandas) | Accepted |
| [0012](0012-multi-source-ingestion.md) | Four source systems, four delivery patterns, one contract layer | Accepted |
| [0013](0013-orchestration-and-scheduling.md) | Orchestration: sensor, condition, fan-out, schedule in Israel time | Accepted |
| [0014](0014-fx-rates-failover.md) | FX rates: two providers, survivorship, as-of join, fail on stale | Accepted |
| [0015](0015-course-runtime.md) | Course runtime: in-browser SQL and Python, and the tutor function | Accepted |
| [0016](0016-accounts-and-backend.md) | Accounts and backend for the Data Atlas site: Supabase, username-only auth, RLS, event-log progress | Accepted |
| [0016](0016-site-shell-and-design-system.md) | Site shell: React SPA, path routes, token-driven design system, Vercel | Accepted |
| [0017](0017-lesson-renderer-and-learning-path.md) | Lesson renderer, path map and Phase A content | Accepted |
| [0018](0018-sql-academy-and-arena.md) | SQL academy and arena: datasets, widgets, progress events | Accepted |
| [0019](0019-project-hub-generated-from-code.md) | The project hub is generated from the repository, with hand-written Hebrew notes on top | Accepted |
| [0020](0020-org-map-and-business-english.md) | The organisation map is data, not lessons, and business English is a first-class course area | Accepted |
| [0021](0021-social-layer.md) | The social layer is friends-only, enforced by RLS, with the server's clock deciding races | Accepted |

Note: two ADRs carry the number 0016 because two threads picked the free number at the same time (see lesson m45-l4). Both stay as they are, since ADRs are never renumbered; the next free number is 0022.

Template: [`template.md`](template.md).
