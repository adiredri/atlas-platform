# 0013. Orchestration: a sensor, a condition, a fan-out, and a clock in Israel time

- **Status:** Accepted
- **Date:** 2026-12-14

## Context
The platform must run by itself every evening and survive the normal failures of
multi-source life: a source that is late, a source that doesn't deliver, a flaky API, a
run that is re-triggered, a day that must be replayed. And someone must hear about it.

## Options considered
1. **External orchestrator (Airflow / Azure Data Factory)** calling Databricks. The usual
   choice when many platforms must be coordinated; one more system to run and pay for.
2. **File-arrival trigger** on the landing volume: runs as soon as data lands, but four
   sources land at different times, so it either runs four times or needs a gate anyway.
3. **Lakeflow Jobs with a schedule and an in-job sensor** (chosen).

## Decision
- Two scheduled jobs in `Asia/Jerusalem`: `source_systems_daily` at 19:30 and
  `commissions_pipeline` at 20:00. A named time zone follows daylight saving time; a UTC
  cron would run at 21:00 half the year.
- `check_sources` is the first task: missing **critical** source -> fail, with 3 retries
  10 minutes apart (a sensor made of retries: late data is waited for, missing data stops
  the run before anything is published). Missing **optional** source -> a task value.
- `crm_delivered` is a **condition task** on that task value; the CRM ingest only runs
  when the CRM delivered. Silver uses `run_if: NONE_FAILED` so a skipped branch doesn't
  skip the rest of the run.
- The four ingests **fan out** in parallel (Free Edition allows 5 concurrent tasks), then
  fan in to Silver. Each has its own retries and timeout; the API client also retries
  inside the task (backoff + jitter) so a blip doesn't cost a task restart.
- `run_date` is a job parameter: empty = today in Israel, or a past date to re-run it.
  Every step is idempotent, so a re-run never duplicates data.
- `max_concurrent_runs: 1` + **queueing**: a second trigger waits instead of interleaving
  writes. Job timeout 90 min; a **health rule** warns by email after 45 min (a normal
  run is ~10); failure emails go to the deploying user.
- **Backfill** = `for_each` over a JSON list of dates (concurrency 1) running the source
  job per day, then **one** catch-up pipeline run: ingestion is incremental, so one run
  processes every delivered day.
- Development mode pauses schedules by default; dev sets `pause_status: UNPAUSED`
  explicitly, because Free Edition is the only workspace and should really run daily.

## Consequences
- The whole DAG is code (`resources/commissions_job.yml`), reviewed and deployed by CI.
- A retry-based sensor costs a short serverless task per check; at scale a file-arrival
  or table-update trigger is cheaper.
- Cross-platform dependencies (e.g. waiting on an SAP export) would push us to option 1.
