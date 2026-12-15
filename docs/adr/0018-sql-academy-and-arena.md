# 0018. SQL academy and arena: datasets, widgets, progress events

- **Status:** Accepted
- **Date:** 2026-12-15

## Context
The Data Atlas site teaches SQL in two places: lessons (module m20-m25, six levels) and a
LeetCode-style arena of problems. Both run queries in the browser (ADR 0015) and both must give
the same answers in CI and on the learner's device. We also need examples that feel like the
real project, not a generic `employees` table.

## Options considered
1. One dataset per problem (inline). Simple to author, but 150 problems would mean 150 near-copies of
   the same payments and agents data, and learners would meet a new schema every time.
2. A few shared datasets shaped like the repo's contracts. Learners learn the schema once and reuse it
   across lessons. A dataset is a YAML file, so it is reviewed like code. Cost: changing a dataset
   changes every problem that uses it, so CI must re-run all solutions (it does).
3. Load real Bronze/Silver samples. Realistic, but it ties the course to the Databricks workspace and to PII.

## Decision
- Eight shared datasets in `course/datasets/` (`agents`, `policies`, `commissions`, `payments`,
  `agent_history`, `events`, `fx`, `recon`), generated deterministically by `generate_datasets.py`
  (seed 2026) from the shapes of `src/commissions_pipeline/contracts/*.yaml`. They contain planted edge
  cases on purpose: NULL emails, a terminated agent, stale commission rates, an overpaid and a missing
  payment, duplicate payment versions, SCD2 tier changes, weekend gaps in FX rates.
- Problems live in `course/problems/sql/`, lessons in `course/modules/m20..m25`. The default engine is
  SQLite; DuckDB is used only when a problem needs `QUALIFY`, `MERGE`, `PIVOT` or `ASOF`.
- A lesson front matter `widget: sql-<dataset>` mounts `SqlPlayground` (ids in
  `site/src/features/arena/widgets.ts`); the starter query is the first SQL block of the lesson's
  "שחק עם זה" section.
- The arena records progress only through the shared contract `track('problem_attempt' | 'hint_opened')`
  from `@/platform/progress/store`, plus a local store (`atlas.arena.v1`) so it works offline and for
  guests. Interview mode (timer by difficulty, no hints) is local state and its result is stored per problem.
- Diagnostics (known wrong answers mapped to Hebrew messages) are part of the problem YAML and are
  checked by CI so that none fires on the correct result.

## Consequences
- Adding a table or changing a value in a dataset can break a problem. `python -m tools.course_ci validate`
  catches it, so datasets are only changed together with the affected problems.
- Learners meet the same agents and policies throughout, and the tables can be linked to the repo.
- Module ids m20-m25 use `order` 100-105, so the path map must filter them: SQL has its own page `/sql`.
- The site build must provide `/content/` (course build) and `/engines/` (asset prep); this is wired in
  the deploy workstream.
