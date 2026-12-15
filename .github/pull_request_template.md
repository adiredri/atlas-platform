## What and why

## Checks
- [ ] A line was added under `Unreleased` in `CHANGELOG.md` (or this PR has the `no-changelog` label)
- [ ] `ruff`, `black --check` and `pytest tests/unit` pass
- [ ] If a file under `src/`, `jobs/`, `resources/`, `sql/` or `docs/adr/` was renamed or removed, the changelog says so (the learning site links to it)
- [ ] Merging deploys to Databricks: schedules and catalog unchanged, or the change is intended
