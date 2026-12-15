# Commissions pipeline (Databricks, PySpark, Delta)

## Commands
- Install dev deps: `pip install -r requirements-dev.txt` (Python 3.11 only, PySpark workers break on 3.13)
- Run one test file: `python -m pytest tests/unit/test_governance.py -q`
- Run all unit tests: `python -m pytest tests/unit -q`
- Lint and format check: `ruff check . && black --check .`
- Course content check: `python -m tools.course_ci validate`

## Where things are
- Pipeline code: `src/commissions_pipeline/` (ingestion, transformations, aggregations, dq, governance)
- Job and pipeline definitions: `resources/*.yml`, `databricks.yml`
- Decisions: `docs/adr/NNNN-*.md`. A new decision gets the next free number. Check `git log origin/main` first.

## Gotchas
- Silver relies on Delta `MERGE`. Do not add table-level row filters or masks to Silver tables (see ADR 0010).
- `src/commissions_pipeline/` is the teaching material. Course threads read it, they do not edit it.
- Every claim a lesson makes about the repo needs a `code_refs` entry, or `validate` fails.

## Boundaries
- Never run `databricks bundle deploy` or `terraform apply`. Deploys happen in CI after merge.
- Never read or write `.env` files or `*.tfvars`. Secrets live in GitHub and Databricks, not in the repo.
- A PR is not done until the relevant test or `validate` passes and the output was read.
