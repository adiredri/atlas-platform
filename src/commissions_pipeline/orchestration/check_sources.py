# מה הקובץ: חיישן הגעה (sensor), המשימה הראשונה בריצה היומית.
# למה הוא כאן: ה-pipeline רץ לפי שעון, אבל הקבצים מגיעים לפי שעון של מישהו אחר, וצריך שער ביניהם.
# מה נכנס: קובצי _SUCCESS של כל מקור לתאריך הריצה.
# מה יוצא: שורה לכל מקור בטבלת source_deliveries, ערכים למשימות הבאות, או כשל אם חסר מקור קריטי.

"""Arrival sensor: the first task of the daily run. Did every source deliver today?

A pipeline that runs on a clock (20:00) but depends on files that arrive on someone else's
clock needs a gate between the two. This task looks for each source's ``_SUCCESS`` marker
for the run date and decides:

* **critical source missing** (Policy Admin, payments gateway): fail. The job retries this
  task a few times, minutes apart, so a delivery that is just late is waited for (a
  "sensor" built from plain task retries). If it never comes, the run fails before it
  computes anything, which is better than publishing numbers from half the inputs.
* **optional source missing** (CRM, FX vendor): continue, publish the fact as a task value
  so later tasks can branch on it (``crm_arrived`` drives an if/else condition task in the
  job), and record it. CRM data catches up the next day; FX falls back to the ECB API or
  the latest rate.

Every check is appended to ``source_deliveries`` (one row per source per run): the delivery
SLA history that the operations dashboard reads.

``--run-date`` defaults to today in Asia/Jerusalem, the business's time zone, not UTC: at
01:30 Israel time it is still "yesterday" in UTC, and a run date taken from the wrong time
zone looks for the wrong folder.
"""

from __future__ import annotations

import argparse
import os
import sys
from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo

from commissions_pipeline.sources.layout import FX_VENDOR, SOURCES, Source
from commissions_pipeline.utils.tables import table_ref

# תאריך העסק נקבע לפי שעון ישראל ולא UTC.
BUSINESS_TZ = ZoneInfo("Asia/Jerusalem")


# התאריך של היום בישראל.
def business_today(now: datetime | None = None) -> date:
    return (now or datetime.now(UTC)).astimezone(BUSINESS_TZ).date()


# ממיר פרמטר לתאריך. תאריך עתידי נדחה.
def resolve_run_date(value: str | None, now: datetime | None = None) -> date:
    """`--run-date` as a date. Empty means today; a future date is refused."""
    today = business_today(now)
    if not value:
        return today
    run_date = date.fromisoformat(value)
    if run_date > today:
        raise ValueError(f"run date {run_date} is in the future (today is {today})")
    return run_date


# בסוף שבוע לא מצפים לספק השערים.
def expected_today(source: Source, run_date: date) -> bool:
    """FX vendor never publishes at weekends: its absence then is normal, not a miss."""
    return not (source is FX_VENDOR and run_date.weekday() >= 5)


# בודק לכל מקור אם הגיע, ונותן סטטוס.
def check(landing_dir: str, run_date: date) -> list[dict]:
    rows = []
    for s in SOURCES:
        arrived = os.path.exists(s.marker(landing_dir, run_date))
        expected = expected_today(s, run_date)
        rows.append(
            {
                "run_date": run_date,
                "source": s.name,
                "system": s.system,
                "critical": s.critical,
                "expected": expected,
                "arrived": arrived,
                "status": (
                    "ARRIVED"
                    if arrived
                    else ("NOT_EXPECTED" if not expected else "MISSING_CRITICAL" if s.critical else "MISSING_OPTIONAL")
                ),
            }
        )
    return rows


# task value: ערך שמשימה אחת ב-Databricks מעבירה למשימה אחרת. מקומית לא קורה כלום.
def set_task_value(key: str, value: str) -> None:
    """Publish a value to later tasks ({{tasks.check_sources.values.<key>}}).

    Only exists on Databricks; locally it's a no-op so the module stays testable.
    """
    try:
        from databricks.sdk.runtime import dbutils  # type: ignore[import-not-found]

        dbutils.jobs.taskValues.set(key=key, value=value)
    except Exception as e:  # noqa: BLE001 - not on Databricks, or no job context
        print(f"(task value {key}={value} not published: {type(e).__name__})")


# שומר את ההיסטוריה של ההגעות, לדוח ה-SLA.
def record(rows: list[dict], audit_dir: str) -> None:
    from commissions_pipeline.dq.expectations import RUN_ID
    from commissions_pipeline.utils.delta_helpers import write_delta
    from commissions_pipeline.utils.spark_session import get_spark

    spark = get_spark("check-sources")
    checked_at = datetime.now(UTC)
    df = spark.createDataFrame(
        [
            (
                r["run_date"],
                r["source"],
                r["system"],
                r["critical"],
                r["expected"],
                r["arrived"],
                r["status"],
                checked_at,
                RUN_ID,
            )
            for r in rows
        ],
        "run_date date, source string, system string, critical boolean, expected boolean, "
        "arrived boolean, status string, checked_at timestamp, run_id string",
    )
    write_delta(df, table_ref(audit_dir, "source_deliveries"), mode="append", merge_schema=True)


# כשחסר מקור קריטי יוצאים עם שגיאה, וה-job מנסה שוב אחרי כמה דקות.
def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--landing-dir", required=True)
    parser.add_argument("--run-date", default="", help="YYYY-MM-DD; empty = today (Israel)")
    parser.add_argument("--audit-dir", default="", help="where to append source_deliveries")
    args = parser.parse_args(argv)

    run_date = resolve_run_date(args.run_date)
    rows = check(args.landing_dir, run_date)
    for r in rows:
        print(f"{run_date} {r['source']:>16s}: {r['status']}")
    if args.audit_dir:
        record(rows, args.audit_dir)

    by_name = {r["source"]: r for r in rows}
    set_task_value("run_date", run_date.isoformat())
    set_task_value("crm_arrived", str(by_name["crm_cdc"]["arrived"]).lower())
    missing = [r["source"] for r in rows if r["status"] == "MISSING_CRITICAL"]
    if missing:
        print(
            f"Critical source(s) not delivered for {run_date}: {', '.join(missing)}. "
            "Failing so the job retries this check; downstream tasks will not run.",
            file=sys.stderr,
        )
        sys.exit(1)


if __name__ == "__main__":
    main()
