"""Jobs and tasks of the Databricks bundle, read from resources/*.yml and pyproject.toml.

Nothing is typed in by hand here: the DAG, the retries, the schedule and the entry points are the
bundle's own. Which tables a task builds is derived by following the entry point to its module
(and, for the Silver and Gold orchestrators, to the modules they call) in the table analysis.
"""

from __future__ import annotations

import ast
import re
import tomllib
from pathlib import Path

import yaml

from .analyze import TableInfo

# quartz: sec min hour day-of-month month day-of-week
_QUARTZ = re.compile(r"^0 (\d{1,2}) (\d{1,2}) \* \* \?$")


def entry_points(repo: Path) -> dict[str, str]:
    """commissions_silver -> src/commissions_pipeline/transformations/run_silver.py"""
    scripts = tomllib.loads((repo / "pyproject.toml").read_text(encoding="utf8"))["project"][
        "scripts"
    ]
    out = {}
    for name, target in scripts.items():
        module = target.split(":")[0]
        out[name] = "src/" + module.replace(".", "/") + ".py"
    return out


def _imported_modules(repo: Path, path: str) -> list[str]:
    """Paths of the pipeline modules a file imports with `from commissions_pipeline.<pkg> import a, b`."""
    tree = ast.parse((repo / path).read_text(encoding="utf8"))
    out = []
    for n in ast.walk(tree):
        if (
            isinstance(n, ast.ImportFrom)
            and n.module
            and n.module.startswith("commissions_pipeline.")
        ):
            base = "src/" + n.module.replace(".", "/")
            for alias in n.names:
                cand = f"{base}/{alias.name}.py"
                if (repo / cand).exists():
                    out.append(cand)
    return out


def tables_built_by(repo: Path, module_path: str, tables: dict[str, TableInfo]) -> list[str]:
    paths = (
        {module_path, *_imported_modules(repo, module_path)}
        if "/run_" in module_path
        else {module_path}
    )
    return sorted(
        t.key
        for t in tables.values()
        if t.writer and t.writer.path in paths and t.name not in ("dq_log", "ingest_log")
    )


def _schedule(sched: dict | None) -> dict | None:
    if not sched:
        return None
    cron = str(sched.get("quartz_cron_expression", ""))
    m = _QUARTZ.match(cron)
    return {
        "cron": cron,
        "timezone": sched.get("timezone_id", "UTC"),
        "time": f"{int(m.group(2)):02d}:{int(m.group(1)):02d}" if m else None,
        "paused_in": "var.job_pause_status",
    }


def _task(repo: Path, t: dict, eps: dict[str, str], tables: dict[str, TableInfo]) -> dict:
    deps = []
    for d in t.get("depends_on") or []:
        deps.append(
            {"task": d["task_key"], **({"outcome": d["outcome"]} if "outcome" in d else {})}
        )
    out: dict = {
        "key": t["task_key"],
        "depends_on": deps,
        "run_if": t.get("run_if", "ALL_SUCCESS"),
        "max_retries": t.get("max_retries", 0),
        "retry_interval_s": (t.get("min_retry_interval_millis") or 0) // 1000,
        "timeout_s": t.get("timeout_seconds"),
    }
    if "python_wheel_task" in t:
        pw = t["python_wheel_task"]
        module = eps[pw["entry_point"]]
        out |= {
            "kind": "python",
            "entry_point": pw["entry_point"],
            "code": {"path": module, "symbol": "main"},
            "builds": tables_built_by(repo, module, tables),
        }
    elif "condition_task" in t:
        c = t["condition_task"]
        out |= {"kind": "condition", "condition": f"{c['left']} {c['op']} {c['right']}"}
    elif "run_job_task" in t:
        out |= {"kind": "run_job", "job": str(t["run_job_task"]["job_id"]).split(".")[-2]}
    elif "for_each_task" in t:
        fe = t["for_each_task"]
        inner = fe["task"]
        out |= {
            "kind": "for_each",
            "concurrency": fe.get("concurrency"),
            "inputs": fe["inputs"],
            "job": str(inner["run_job_task"]["job_id"]).split(".")[-2],
        }
    else:
        out["kind"] = "other"
    return out


def read_jobs(repo: Path, tables: dict[str, TableInfo]) -> list[dict]:
    eps = entry_points(repo)
    data = yaml.safe_load((repo / "resources/commissions_job.yml").read_text(encoding="utf8"))
    out = []
    for jid, j in data["resources"]["jobs"].items():
        out.append(
            {
                "id": jid,
                "name": j.get("name", jid),
                "kind": "job",
                "description": " ".join(str(j.get("description", "")).split()),
                "schedule": _schedule(j.get("schedule")),
                "max_concurrent_runs": j.get("max_concurrent_runs", 1),
                "queue": bool((j.get("queue") or {}).get("enabled")),
                "timeout_s": j.get("timeout_seconds"),
                "parameters": [
                    {"name": p["name"], "default": p.get("default", "")}
                    for p in j.get("parameters", [])
                ],
                "code": {
                    "path": "resources/commissions_job.yml",
                    "symbol": f"resources.jobs.{jid}",
                },
                "tasks": [_task(repo, t, eps, tables) for t in j.get("tasks", [])],
            }
        )
    pl = yaml.safe_load((repo / "resources/pipelines.yml").read_text(encoding="utf8"))
    for pid, p in pl["resources"]["pipelines"].items():
        out.append(
            {
                "id": pid,
                "name": p.get("name", pid),
                "kind": "pipeline",
                "description": "Lakeflow Declarative Pipeline (ADR 0009): the same flow, declared instead of orchestrated.",
                "schedule": None,
                "continuous": bool(p.get("continuous")),
                "serverless": bool(p.get("serverless")),
                "code": {"path": "resources/pipelines.yml", "symbol": f"resources.pipelines.{pid}"},
                "source": {"path": "pipelines/commissions_ldp.py", "symbol": "@file"},
                "tasks": [],
            }
        )
    return out
