# Changelog

All notable changes to the platform are listed here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versioning: [SemVer](https://semver.org/). The learning site that teaches with this code has its own changelog in [data-atlas](https://github.com/adiredri/data-atlas).

## [Unreleased]

### Added
- Hebrew study comments in the code, SQL, YAML, Terraform, Docker and configuration files.
- VS Code settings, tasks, debug configurations and recommended extensions (`.vscode/`), with a Hebrew guide (`docs/vscode_he.md`).
- "Commissions operations" AI/BI dashboard, deployed by the bundle (`resources/dashboards.yml`, `sql/dashboard/commissions.lvdash.json`).
- Right to erasure reaches Bronze: erased agents' email and phone are redacted from the raw CRM lines and old Delta files are purged (`governance/erasure.py`, ADR 0040).
- Hebrew study documents: failure drills (`docs/failure_drills_he.md`) and what changes at 100 times the data (`docs/scaling_100x_he.md`).
- `CHANGELOG.md`, `CLAUDE.md` (with the release routine), `docs/VERSIONING.md`, CODEOWNERS, PR template, a changelog check and monthly Dependabot updates.

### Changed
- Python is formatted at 120 columns without magic trailing commas, so an expression stays on one line when it fits. The syntax tree is unchanged.
- Data dictionary, ERD and architecture cover every table.
- GitHub Actions are pinned to commit SHAs (Dependabot keeps them current).
- The repository holds the platform only. The Data Atlas learning site (`site/`, `course/`, `backend/`, `tools/course_ci/`, ADRs 0015-0021) moved to [data-atlas](https://github.com/adiredri/data-atlas) with its history (ADR 0022 there). CI and the Databricks CD no longer need `paths-ignore`, and the bundle no longer needs `sync.exclude`.
- Renamed to `atlas-platform` (GitHub redirects the old name `insurance-agent-commissions`); links in the setup guide updated. Dependabot watches GitHub Actions only (the Python pins follow the Databricks runtime).

### Fixed
- The Terraform workflow checks format and syntax without a cloud account, and skips plan and apply when Azure credentials are not configured instead of failing.
- Data contracts are read as UTF-8 on every operating system.
- The seed history no longer contains payment runs dated in the future, reconciliation marks a month that isn't due yet as `NOT_DUE` instead of an unexplained gap, and a future-dated payment raises a data-quality warning.
- The CSV file manifest identifies files by full path, so a file with the same name in another folder is no longer skipped.
- `agent_leaderboard` ranks without moving all rows to a single task (same ranks as before).
- Local Jupyter (`docker/docker-compose.yml`) is published on `127.0.0.1` only. It runs without a token and was reachable by anyone on the same network.
### Removed
- `jobs/` (unused wrappers: the Databricks tasks run the wheel entry points). Lessons in Data Atlas that link these files need an update on the next pin bump.

## 0.1.0 (the version in `pyproject.toml`; the deployed wheel gets a unique dev version on every deploy, ADR 0011)

History before this changelog, by roadmap phase:

- **Phase 7** (2026-12-14): daily multi-source system. Four simulated source systems, orchestrated pipeline job at 20:00 Asia/Jerusalem (sensor, condition, fan-out, retries, backfill), FX failover, three new Gold tables (ADRs 0012-0014).
- **Phases 3-5** (2026-12-12): Lakeflow Declarative Pipeline alongside the job, governance (PII masking, row-level security via serving views), monitoring and health table, interview prep.
- **Phase 2** (2026-12-12): incremental, idempotent loads with data contracts and edge cases (late data, duplicates, schema drift).
- **Phase 1** (2026-12-12): serverless Databricks bundle on Unity Catalog, wheel packaging, GitHub Actions CD.
- **Phase 0** (2026-12-12): DQ tautology and chargeback join bug fixed, Unity-Catalog-safe lineage, tests and ADRs.
- **Initial scaffold**: medallion pipeline on PySpark + Delta, synthetic data generator, custom DQ framework, Terraform for Azure.
