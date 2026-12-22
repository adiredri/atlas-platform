# Architecture Decision Records

An ADR is a short note that records one significant decision: the context, the
options considered, what was chosen, and the trade-offs accepted. They are
never edited after acceptance; a changed decision gets a new ADR that
supersedes the old one, so the history of *why* stays readable.

ADRs 0015 and up (the Data Atlas site and course, and the repository split) are in [data-atlas](https://github.com/adiredri/data-atlas/tree/main/docs/adr); the two repositories share one numbering (the Data Atlas hub reads both): the next free number is **0041**; check both repositories before taking it.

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
| [0040](0040-erasure-in-bronze.md) | Right to erasure reaches Bronze: redact the raw line, then purge history | Accepted |

Template: [`template.md`](template.md).
