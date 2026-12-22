# מה הקובץ: עטיפה קצרה שמפעילה את שער האיכות משורת הפקודה.
# למה הוא כאן: ה-CI קורא לו אחרי ריצת הבדיקה מקצה לקצה.

"""CI gate: fail the build if any error-severity DQ check failed in the last Silver run.

Usage: python scripts/check_dq_gate.py [--dq-log-path data/silver/_dq_log]
Thin wrapper around ``commissions_pipeline.dq.gate`` (also a Databricks job task).
"""

from commissions_pipeline.dq.gate import main

if __name__ == "__main__":
    main()
