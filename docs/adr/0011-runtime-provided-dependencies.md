# 0011. Don't put lower bounds on runtime-provided compiled libraries

- **Status:** Accepted
- **Date:** 2026-12-12

## Context
The first real deploy to Databricks Free Edition failed in `seed_landing_data`:

```
ValueError: numpy.dtype size changed, may indicate binary incompatibility.
Expected 96 from C header, got 88 from PyObject
```

Serverless environment version 2 ships `numpy` and `pandas` preinstalled, with pandas'
C extensions compiled against that exact numpy. Our wheel declared `numpy>=1.24`. That
is above the runtime's numpy, so when pip installed the wheel it upgraded numpy on its
own. The runtime's pandas then failed to import. Local runs and CI never caught this
because there pip installs numpy and pandas together as a matching pair.

## Options considered
- **Pin exact versions** (`numpy==1.26.4`, `pandas==2.2.1`): reproducible, but pip
  replaces both runtime packages on every run (slower start-up), and anything else in
  the runtime built against the old numpy can still break.
- **Move to a newer `environment_version`**: helps today, but the same trap comes back
  the next time our bounds move ahead of the runtime.
- **Declare them without bounds**: pip sees they are already installed and leaves them.
  We use only long-stable pandas APIs (DataFrame, concat, to_datetime, Period, to_csv).

## Decision
Libraries that the Databricks runtime provides and that are compiled against each other
(numpy, pandas, pyarrow) go into the wheel **without version bounds**. Pure-Python libraries
(faker, pyyaml) keep their minimum versions. Exact pins stay in `requirements.txt`, which is
used only for local and CI runs.

### Follow-up: cached serverless environments
Removing the bounds alone did not fix the next run. It failed with the same error because
serverless **caches a task's environment by its dependency spec**. Our wheel was still
`0.1.0`, so the cached environment with the upgraded numpy was reused. The bundle now
sets `dynamic_version: true` on the wheel artifact. Every deploy then gets a unique wheel
version, which forces a fresh environment and makes it impossible to run stale code under
the old version number.

## Consequences
- The wheel installs on serverless without replacing any runtime packages.
- Local and CI runs use newer pandas than serverless env 2 (1.5.x), so a pandas-2-only API
  would pass CI and fail in Databricks. The deploy's seed run is the guard against that.
- Interview angle: "dependency conflicts between your wheel and the platform runtime" is a
  common production incident. The fix is knowing which packages the platform owns.
