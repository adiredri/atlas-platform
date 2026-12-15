# 0019. The project hub is generated from the repository, with hand-written Hebrew notes on top

- **Status:** Accepted
- **Date:** 2026-12-15

## Context
The Data Atlas site has a section that explains the commissions project itself: every table, every job, every decision.
Pages written by hand would be wrong within a week, because the pipeline keeps changing (nine tables were added in Phase 7
alone). The pages must teach in Hebrew, so some text has to be written by a person.

## Options considered
1. **All by hand.** Best prose, but it drifts silently from the code. Rejected.
2. **All generated.** Never stale, but the output is English code names without explanation. Rejected.
3. **Structure from the code, explanation from notes, and a check that ties them together.** Chosen.

For the structure there were two ways to learn which tables exist and how they connect:
- *Run the pipeline* on tiny data and read the schemas from Spark. Exact types and real sample rows, but it is slow (about
  ten minutes) and cannot say which module writes which table.
- *Read the Python* with `ast`. Fast and answers "who writes and reads what", but cannot know column types.

## Decision
Use both. `tools/course_ci/hub/analyze.py` reads the code with `ast` (writers, readers, `Check(...)` data-quality rules,
contracts, jobs from the Databricks bundle files, the ADR index). `snapshot.py` runs the real pipeline for two simulated days
and records every table's columns, types and three masked sample rows in `course/hub/schemas.json`. The generator fails if the
two disagree about which tables exist. Hebrew explanations live in `course/hub/notes/*.yaml`, keyed by table, job and ADR; the
generator fails when a table or job has no note, or when a note points at something that no longer exists. An ADR without a note is left out with a warning, so an ADR written in another PR never breaks this check.

Outputs are `course/hub/tables/<id>.yaml` (validated by the course schema in `course/schema/table.schema.json`) and
`site/src/features/hub/data/hub.json`, which the site loads as one lazy chunk. Both are committed so the site builds without
Python or Spark. `.github/workflows/hub.yml` regenerates them in CI and fails on a diff, and a second job re-runs the pipeline
and fails when a table's columns or types changed.

## Consequences
- Adding a table or a task without a note fails CI with a message that names it, so the hub cannot silently go stale. A new ADR shows up in the hub once its Hebrew note is added.
- The Spark job in CI adds about ten minutes, but only runs when pipeline code, bundle resources or the hub change.
- Links into GitHub use the `main` branch, so the line numbers shown can drift by a few lines until the next regeneration.
- Two ADRs can share a number when threads work in parallel (0016 does today); notes for those are keyed `<id>-<slug>`.
