# Data Atlas Platform: Insurance Agent Commissions & Payments

> Part of **Data Atlas**: this repository is the data platform (PySpark, Delta, Databricks). The Hebrew learning site and course that teaches with it is [data-atlas](https://github.com/adiredri/data-atlas); its lessons link to the exact lines of this code (pinned by `platform.lock` over there).

| | |
|---|---|
| Status | phases 0-7 done: medallion pipeline, incremental and idempotent loads, Lakeflow pipeline, governance, monitoring, daily multi-source orchestration |
| Runs on | Databricks Free Edition (serverless), deployed by GitHub Actions; Azure Terraform is written but not applied |
| Version | see [`CHANGELOG.md`](CHANGELOG.md) and [`docs/VERSIONING.md`](docs/VERSIONING.md) |
| Rules for Claude | [`CLAUDE.md`](CLAUDE.md) |

A production-shaped lakehouse pipeline that simulates and processes commission
payments for an insurance company's independent sales agents — new business
and renewal commissions, upline overrides, chargebacks on early policy
cancellations, and reconciliation between the commission engine and the
finance payment system.

Built as an end-to-end senior data engineering portfolio project: synthetic
data generation → medallion architecture (Bronze/Silver/Gold) on PySpark +
Delta Lake → data quality gates → CI/CD → infrastructure as code for Azure +
Databricks.

## Why this domain

Insurance commissions are a genuinely hard data problem, not a toy dataset:
tiered rates that change over time, an agent hierarchy that pays overrides
upstream, money that has to be *clawed back* when a policy cancels early, and
two independent systems (the commission engine and finance) that need to
reconcile to the penny every pay period. That last part — [`reconciliation_report`](docs/data_dictionary.md#goldreconciliation_report)
— is the table a real commissions team would actually watch.

## Architecture

See [`docs/architecture.md`](docs/architecture.md) for the full diagram, and
[`docs/adr`](docs/adr) for the architecture decision records (the *why* behind each choice). In short:

```
raw source CSVs → Bronze (Delta, as-is + lineage) → Silver (cleaned, deduped, SCD2, DQ-gated) → Gold (business marts)
```

The same code runs identically on a laptop (writing to `data/`) or on
Databricks against ADLS (writing to `abfss://...`) — see `LAKEHOUSE_ROOT` in
[`src/commissions_pipeline/config.py`](src/commissions_pipeline/config.py).

## Tech stack

| Layer | Tool |
|---|---|
| Processing | PySpark 3.5, Delta Lake |
| Orchestration (cloud) | Databricks Jobs, deployed via Databricks Asset Bundles |
| Cloud platform | Azure (ADLS Gen2, Azure Databricks, Key Vault) |
| Infrastructure as Code | Terraform |
| CI/CD | GitHub Actions (lint, test, DQ gate, bundle deploy, Terraform plan/apply) |
| Data quality | Custom lightweight expectations framework (see [`src/commissions_pipeline/dq`](src/commissions_pipeline/dq)) |
| Testing | pytest, local Spark |
| Local dev | Docker / docker-compose |

## Repo structure

```
src/commissions_pipeline/
  config.py                  # paths + business rule constants, single source of truth
  ingestion/                 # synthetic data generator + Bronze ingest
  transformations/           # Silver: cleaning, dedup, SCD2, DQ checks
  aggregations/              # Gold: commission summary, leaderboard, reconciliation, ...
  sources/, orchestration/   # source-system simulator, arrival sensor
  governance/, monitoring/   # PII masking and erasure, pipeline health
  contracts/                 # one YAML data contract per source
  dq/                        # dependency-free data-quality check framework
  utils/                      # Spark session factory, Delta upsert/SCD2 helpers
resources/, databricks.yml    # Databricks Asset Bundle (jobs, schedules, pipeline, dashboard)
pipelines/                    # the same flow as a Lakeflow Declarative Pipeline
sql/                          # dashboard (as code) and SQL editor queries
infra/terraform/              # Azure resources: ADLS Gen2, Databricks workspace, Key Vault
docker/                       # local dev environment (avoids Windows/Spark friction entirely)
tests/unit/                   # pytest — generator business rules + transformation logic
docs/                         # architecture, ERD, data dictionary, ADRs
.github/workflows/            # CI, CD-Databricks, CD-Terraform
```

## Getting started

### Option A — Docker (recommended, especially on Windows)

PySpark on native Windows needs `winutils.exe`/Hadoop native libraries to
behave; Docker sidesteps that entirely.

```bash
docker compose -f docker/docker-compose.yml run --rm pipeline bash
```

Then inside the container:

```bash
python -m commissions_pipeline.ingestion.generate_synthetic_data --num-agents 300 --num-policies 15000
python -m commissions_pipeline.ingestion.bronze_ingest
python -m commissions_pipeline.transformations.run_silver
python -m commissions_pipeline.aggregations.run_gold
pytest tests/unit -v
```

Or launch Jupyter for exploration: `docker compose -f docker/docker-compose.yml up jupyter` → http://localhost:8888 (no password, so it is published to this computer only).

### Option B — native Python (Linux/macOS, or Windows with a JDK + Hadoop winutils already configured)

```bash
python -m venv .venv && source .venv/bin/activate   # .venv\Scripts\activate on Windows
pip install -r requirements-dev.txt
export PYTHONPATH=src   # $env:PYTHONPATH="src" on PowerShell

python -m commissions_pipeline.ingestion.generate_synthetic_data
python -m commissions_pipeline.ingestion.bronze_ingest
python -m commissions_pipeline.transformations.run_silver
python -m commissions_pipeline.aggregations.run_gold
```

Each stage is a separate, idempotent command — re-run any of them independently
once its upstream input exists. Or run all four in one shot with
`scripts/run_pipeline.sh` (bash) / `scripts/run_pipeline.ps1` (PowerShell).

## Reading the code in VS Code

Open the folder in VS Code and accept the recommended extensions: tasks, tests and debugging are preconfigured. The code carries Hebrew study comments. First-time setup (Hebrew): [`docs/vscode_he.md`](docs/vscode_he.md).

## A daily multi-source system

Every evening the platform runs by itself on Databricks (times are Asia/Jerusalem):

```
19:30  source_systems_daily   four systems deliver "today" into the landing volume
         Policy Admin (CSV) · payments gateway (JSON events) · agent CRM (CDC) · FX vendor (file)
20:00  commissions_pipeline
         check_sources (sensor, retries 3 x 10 min)
           ├─ ingest_policy_admin      CSV manifest
           ├─ ingest_payment_events    Auto Loader
           ├─ crm_delivered? ── yes ── ingest_crm_cdc   Auto Loader
           └─ ingest_fx_rates          vendor file + ECB API (backoff, failover)
         silver_transform (NONE_FAILED) ─┬─ gold_aggregate ─┐
                                         ├─ dq_gate ────────┴─ apply_governance
                                         └─ pipeline_health (ALL_DONE)
on demand  commissions_backfill   for_each date -> sources deliver, then one catch-up run
```

New marts: `premium_collection_recon` (PAS billing vs gateway collections),
`agent_golden_record` + `agent_master_conflicts` (AMS vs CRM, survivorship rules).
Decisions: [ADR 0012](docs/adr/0012-multi-source-ingestion.md),
[ADR 0013](docs/adr/0013-orchestration-and-scheduling.md),
[ADR 0014](docs/adr/0014-fx-rates-failover.md). Operating guide (Hebrew):
[`docs/daily_operations_he.md`](docs/daily_operations_he.md).

## Incremental processing and edge cases

| Edge case | How it's handled | Where |
|---|---|---|
| Re-runs / retries | File manifest in Bronze + watermark and MERGE in Silver: re-running is a no-op | [ADR 0006](docs/adr/0006-incremental-ingestion-and-idempotency.md) |
| Duplicates and corrections | Dedup by primary key, latest ingested version wins, MERGE only if newer | `transformations/_incremental.py` |
| Schema drift | Bronze is all-string with `mergeSchema`; Silver checks the data contract (missing required = stop, new column = warn) | [ADR 0007](docs/adr/0007-string-bronze-and-data-contracts.md) |
| Column order drift | Files grouped by header and combined with `unionByName` | `ingestion/bronze_ingest.py` |
| Late-arriving data | Kept in its true period, surfaced in `gold.late_adjustments`, reconciliation marks it `LATE_ARRIVAL` | [ADR 0008](docs/adr/0008-late-arriving-data.md) |
| Backfill / bug fix | `bronze_ingest --reprocess`, `run_silver --full-refresh` | CLI flags |
| Half-written delivery | `_SUCCESS` marker written last, temp-file + rename; consumers skip unmarked folders | [ADR 0012](docs/adr/0012-multi-source-ingestion.md) |
| Duplicate / late / malformed events | dedup on `event_id`, insert-only MERGE, quarantine of unparseable lines | `transformations/fact_premium_collections.py` |
| CDC out of order, deletes | SCD2 ordered by LSN; delete = tombstone + PII erased in all versions | `transformations/dim_agent_crm.py` |
| Source didn't deliver | sensor: critical = fail after retries, optional = condition task skips its branch | [ADR 0013](docs/adr/0013-orchestration-and-scheduling.md) |
| API down / weekend / stale FX | vendor + ECB with backoff, as-of join, fail if > 5 days old | [ADR 0014](docs/adr/0014-fx-rates-failover.md) |
| Two systems disagree | survivorship per attribute + conflict queue | `aggregations/agent_master_data.py` |
| Run date across time zones | empty `run_date` = today in Asia/Jerusalem, future dates refused | `orchestration/check_sources.py` |

Each case has a test in `tests/unit/` (`test_incremental_edge_cases.py`,
`test_multi_source_pipeline.py`, `test_source_simulator.py`, `test_orchestration.py`).

## Governance

Generated from the data contracts ([ADR 0010](docs/adr/0010-governance-serving-views.md)),
applied by the `apply_governance` job task:

- `commissions_serving` views over every published table: PII masked for anyone outside
  `pii_readers` (including derived PII such as Gold `agent_name`), Gold rows filtered per
  agency through the `agency_access` table.
- PII class, owner and freshness SLA as Unity Catalog tags; analysts get the serving
  schema only.

## Observability and cost

- `gold.pipeline_health` (job task `pipeline_health`, runs even when upstream fails): one row per
  source with freshness vs. the contract SLA, rows ingested by the last run and the latest DQ
  outcome, rolled into `OK / WARN / STALE / FAILING`.
- [`sql/dashboard`](sql/dashboard): queries for an AI/BI dashboard (payroll, reconciliation,
  risk and late data, pipeline health), reading the governed serving views.
- [`sql/monitoring/cost_per_run.sql`](sql/monitoring/cost_per_run.sql): DBUs and list cost per
  run from system tables, attributed through the job's `domain` tag.

## Data quality

Every Silver transformation runs a set of `Check`s (not-null, uniqueness,
positive-value, enum-membership) via [`dq/expectations.py`](src/commissions_pipeline/dq/expectations.py).
Checks that guard quarantined rows run on *all* incoming rows and carry a
`max_failure_ratio` tolerance: a normal trickle of bad source rows is
quarantined, a spike stops the run (see [ADR 0003](docs/adr/0003-quarantine-with-failure-tolerance.md)).
`error`-severity failures raise and stop the pipeline (this is what fails CI);
`warn`-severity failures are logged but don't block. All results — pass or
fail — are appended to `silver/_dq_log` for trend monitoring. Rows that fail
a hard check are written to `silver/_quarantine/<table>` instead of being
silently dropped.

The synthetic generator deliberately injects realistic messiness — duplicate
re-extracted rows, a few null premiums, a couple of sign-flipped commission
amounts, and a handful of payment/commission reconciliation breaks — so these
checks (and the reconciliation report) have real problems to catch, not a
clean toy dataset.

## Testing & CI

`pytest tests/unit` covers the generator's business rules (pure pandas, no
Spark needed) and the Silver/Gold transformation logic (local Spark + Delta,
using small in-memory fixtures). GitHub Actions (`.github/workflows/ci.yml`)
runs lint → unit tests (with an 80% coverage floor) → a full end-to-end smoke test on a small synthetic
dataset → a DQ gate that fails the build on any error-severity check failure.

## Cloud deployment (Databricks)

The same code runs on Databricks as a **serverless job** that writes **Unity Catalog
managed tables** (`<catalog>.commissions_{bronze,silver,gold}.*`), deployed with a
[Databricks Asset Bundle](databricks.yml):

- The package is built as a wheel; each job task is a `python_wheel_task` entry point.
- `resources/schemas.yml` creates the three schemas and the `landing` volume.
- `resources/commissions_job.yml` defines `seed_landing_data` and the daily
  `commissions_pipeline` job (bronze → silver → gold, plus a DQ gate task).
- Locations decide the mode: a path (`data/silver`) means Delta files, a
  `catalog.schema` (`workspace.commissions_silver`) means UC tables
  ([`utils/tables.py`](src/commissions_pipeline/utils/tables.py)), so nothing in the
  transformations changes between laptop and cloud.

It targets **Databricks Free Edition** first (free, no credit card;
[ADR 0004](docs/adr/0004-databricks-free-edition-as-first-cloud-target.md)). Setup guide:
[`docs/setup_databricks_free_edition.md`](docs/setup_databricks_free_edition.md).
After the two GitHub secrets exist, every merge to `main` deploys to dev, and the
*CD - Deploy to Databricks* workflow can be run manually to seed data and run the job.

[`infra/terraform`](infra/terraform) remains the path to a paid Azure environment
(ADLS Gen2, Azure Databricks Premium, Key Vault, OIDC from GitHub). It validates but is not
applied, since Azure requires a paid subscription:

1. `cd infra/terraform && terraform init && terraform apply -var-file=environments/dev.tfvars`
2. `databricks bundle deploy -t dev --var catalog=<your catalog>`
3. `terraform destroy -var-file=environments/dev.tfvars` when done, to avoid charges

## Learning material

- [`docs/daily_operations_he.md`](docs/daily_operations_he.md) (Hebrew): how the daily
  system works, how to replay a day or a range, what to do when a run fails.
- [`docs/failure_drills_he.md`](docs/failure_drills_he.md) (Hebrew): break the pipeline on purpose and diagnose it.
- [`docs/scaling_100x_he.md`](docs/scaling_100x_he.md) (Hebrew): what changes with 100 times more data.
- [`docs/adr`](docs/adr): the architecture decision records of the platform (0001-0014 and 0040), each with options and trade-offs. Decisions about the learning site are in the Data Atlas repository.
- [`docs/interview_prep_he.md`](docs/interview_prep_he.md) (Hebrew): interview questions from
  Data Engineer to Head of Data, answered with this project, plus STAR stories and a glossary.
- [`docs/setup_databricks_free_edition.md`](docs/setup_databricks_free_edition.md) (Hebrew):
  step-by-step cloud setup.

## Data Atlas (the learning site)

The learning site lives in its own repository, [data-atlas](https://github.com/adiredri/data-atlas) (ADR 0022 there explains the split):
Hebrew lessons that link to real code in this repo, a glossary, SQL and Python practice, an interview room and a project hub
generated from this code. Its checks fail when a lesson points to code that moved, and require every significant file
here (`src/`, `resources/`, `sql/`, `docs/adr/`, `infra/terraform/`, the CI/CD workflows ...) to be covered by a lesson.
So when you rename or add such a file, expect a "bump platform pin" pull request over there that says which lessons to update.

## License

MIT — this is a portfolio/learning project, not insurance advice or a real payments system.
