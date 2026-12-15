# Project hub data

Everything in the "הפרויקט" area of the Data Atlas site comes from here.

| Path | What | Written by |
|---|---|---|
| `schemas.json` | columns, types and 3 masked sample rows of every table, from a real run of the pipeline on tiny data | `python -m tools.course_ci.hub.snapshot` (about 10 minutes, needs Java 17 and `requirements-dev.txt`) |
| `notes/*.yaml` | the Hebrew explanations: tables, shared column descriptions, jobs, ADRs, history, the story, the day timeline, the architecture diagram | a person |
| `tables/<id>.yaml` | one card per table, validated by `course/schema/table.schema.json` | `python -m tools.course_ci.hub` |
| `../../site/src/features/hub/data/hub.json` | everything the hub pages show, as one file the site loads lazily | `python -m tools.course_ci.hub` |

## When you change the pipeline

1. Add a table or column? Run `python -m tools.course_ci.hub`. It names every table, job or task that still needs a note
   in `notes/` and fails until it has one. Column text goes in `notes/columns.yaml` once for all tables that share the column.
2. Changed a schema? Re-run the snapshot, then the generator, and commit both. CI (`.github/workflows/hub.yml`) runs the
   pipeline and fails when `schemas.json` no longer describes it.
3. Wrote an ADR? Add its Hebrew title and summary to `notes/adrs.yaml`. Until then the hub leaves it out and prints a warning.

Lineage arrows are never written by hand: they come from which module reads and writes each table (`tools/course_ci/hub/analyze.py`).
See ADR 0019.

`python -m tools.course_ci.hub --check` writes nothing and fails when the committed output is stale.
