# Versioning and releases

## Two repositories, one project

| Repository | Deploys to | Version lives in | Changelog |
|---|---|---|---|
| `data-atlas-platform` (this one) | Databricks (bundle, GitHub Actions CD) | `pyproject.toml` | `CHANGELOG.md` |
| [`data-atlas`](https://github.com/adiredri/data-atlas) | Vercel (site) and Supabase | `site/package.json`, `course/VERSION` | its own `CHANGELOG.md` |

They are versioned **independently**. The site pins a commit of this repository in its `platform.lock`; lessons, the project hub and the coverage gate read the code at that commit. This repository needs no knowledge of the site.

## What a bump means here

- **patch**: bug fixes that change no table, column or job shape.
- **minor**: new tables, jobs, sources or phases; backwards-compatible schema additions.
- **major**: a breaking change of a Gold or serving table or of a data contract.

Note on `pyproject.toml`: `databricks.yml` sets `dynamic_version: true`, so every deploy stamps a unique wheel version. The number in `pyproject.toml` is the platform's release number, not what runs.

## Release routine

See [`CLAUDE.md`](../CLAUDE.md#release-routine). **Tags use the prefix `platform-v`** (for example `platform-v0.2.0`), never a bare `v*`: a `v*` tag starts the `deploy-prod` job in `cd-databricks.yml`.

## After a platform change

Renaming, moving or deleting a file under `src/`, `jobs/`, `resources/`, `sql/`, `pipelines/`, `docs/adr/`, `infra/terraform/` or the CI/CD workflows breaks lessons in Data Atlas the next time its pin moves. The "Bump platform pin" workflow over there opens a pull request that lists exactly which lessons need an update, so there is nothing to do here except mention the change in this changelog.
