# מה הקובץ: שער איכות (DQ gate).
# למה הוא כאן: המשימה האחרונה ב-job. אם בדיקה חמורה נכשלה, המשימה נצבעת אדום ומישהו רואה את זה.
# מה נכנס: טבלת dq_log.
# מה יוצא: קוד יציאה 0 (תקין) או 1 (כשל).

"""DQ gate: exit non-zero if any error-severity check failed in the latest Silver run.

Runs in CI (against a local Delta path) and as the last task of the Databricks job
(against the Unity Catalog ``dq_log`` table), so a bad run is visible as a red task.
"""

from __future__ import annotations

import argparse
import sys

from pyspark.sql import functions as F

from commissions_pipeline.config import PATHS
from commissions_pipeline.utils.spark_session import get_spark
from commissions_pipeline.utils.tables import read_delta, table_ref


# קורא פרמטרים משורת הפקודה.
def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--silver-dir", default=PATHS.silver)
    parser.add_argument("--dq-log-path", default=None, help="explicit log location (overrides --silver-dir)")
    args = parser.parse_args(argv)

    spark = get_spark("dq-gate")
    log = read_delta(spark, args.dq_log_path or table_ref(args.silver_dir, "_dq_log"))
    # מוצאים את הריצה האחרונה, ובודקים רק את הכשלים שלה.
    latest = log.orderBy(F.col("run_timestamp").desc()).select("run_id").first()
    # יומן ריק הוא בעצמו כשל: כנראה שכבת Silver לא רצה.
    if latest is None:
        print("DQ log is empty: did the Silver layer run?", file=sys.stderr)
        sys.exit(1)
    failed = log.filter((F.col("run_id") == latest["run_id"]) & ~F.col("passed") & (F.col("severity") == "error"))
    count = failed.count()

    if count > 0:
        failed.show(truncate=False)
        print(f"{count} error-severity DQ check(s) failed", file=sys.stderr)
        sys.exit(1)

    print("All error-severity DQ checks passed")


if __name__ == "__main__":
    main()
