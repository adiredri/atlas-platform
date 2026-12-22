# CLAUDE.md: Data Atlas Platform

The Databricks / PySpark / Delta platform for insurance agent commissions. It is also the case study that the learning site [data-atlas](https://github.com/adiredri/data-atlas) teaches with. Read `README.md` first.

## Rules

- Talk to Adir in Hebrew. Code, docstrings, ADRs, commit messages and PR titles are English. Explain new terms and translate them to Hebrew (he is learning).
- The code is Adir's study material: every code and config file starts with a Hebrew comment (what it is, why, input, output) and blocks have a short Hebrew comment. Keep them true when you change code. One expression per line up to 120 columns (black, no magic trailing comma).
- **Zero cost:** Databricks Free Edition (serverless only), GitHub Actions. Never enable paid compute, a paid add-on or a billing API key. Keep CI runs minimal; re-run only what failed.
- The Databricks `dev` target is the live one. A merge to `main` deploys the bundle (`cd-databricks.yml`) with the schedules unpaused (19:30 sources, 20:00 pipeline, Asia/Jerusalem). Do not change schedules, `job_pause_status` or the catalog without being asked.
- `dynamic_version: true` in `databricks.yml` must stay (ADR 0011); do not put lower bounds on numpy/pandas.
- Secrets live in GitHub environments `dev`/`prod`/`infra`; never in the repo. Never touch the MyBiz Supabase project or the Vercel project `business-os`.

## Commands

```bash
pip install -r requirements-dev.txt && export PYTHONPATH=src
ruff check src tests scripts pipelines && black --check src tests scripts pipelines
pytest tests/unit -q
databricks bundle validate -t dev            # needs DATABRICKS_HOST / DATABRICKS_TOKEN
```

Docker alternative and the full run order are in `README.md`; the Hebrew operations guide is `docs/daily_operations_he.md`.

## Pull requests

Branch from `main`, English title, one concern per PR. **Add a line under `Unreleased` in `CHANGELOG.md`** (check `changelog`; label `no-changelog` skips it). A decision that is hard to reverse gets an ADR in `docs/adr/` (shared numbering with data-atlas: next free number is **0041**; check both repositories). A merge to `main` is a real deploy to Databricks: verify the jobs afterwards (`databricks jobs list`, or the workspace UI).

## When you change a file the site teaches

Files under `src/`, `pipelines/`, `resources/`, `sql/`, `infra/terraform/`, `docs/adr/`, the CI/CD workflows and `databricks.yml` are linked from lessons in data-atlas (its coverage gate wants each one linked). Renames and deletions break those links on the next pin bump; say so in the changelog line.

## Release routine

When Adir says "update version", "release", or "add this to the next version":

1. Add each change to `CHANGELOG.md` under `Unreleased` (Added / Changed / Fixed / Removed).
2. Choose the bump (`docs/VERSIONING.md`): new scope = minor, fixes = patch, breaking table or contract change = major.
3. Rename `Unreleased` to `X.Y.Z - YYYY-MM-DD` and open a new empty `Unreleased`.
4. Set `version` in `pyproject.toml`.
5. Refresh the status table at the top of `README.md`.
6. Tag **`platform-vX.Y.Z`** (never a bare `v*`: that starts the prod deploy job) and create a GitHub Release whose body is that changelog section.
7. Tell the coordinator, so the data-atlas pin can be bumped and the build plan registry updated.
8. Save one line to project memory.
