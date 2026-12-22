# מה הקובץ: זכות להישכח (GDPR) בשכבות שמתחת ל-Silver.
# למה הוא כאן: Bronze שומר את השורה הגולמית, ו-Delta שומר גרסאות ישנות. בשניהם יש מידע אישי.
# מה נכנס: טבלת Bronze ורשימת מזהי סוכנים שביקשו מחיקה.
# מה יוצא: מייל וטלפון מוחלפים ב-null, והגרסאות הישנות מנוקות (VACUUM).
# אידמפוטנטי: הרצה נוספת לא משנה דבר.

"""Right to erasure (GDPR "right to be forgotten") below the Silver layer.

Silver nulls an erased agent's email and phone, but Bronze keeps the raw CDC lines exactly
as the CRM sent them, and Delta keeps old file versions for time travel. Both still hold the
personal data, so both are handled here (ADR 0040):

1. **Redact** the raw line: only the `email` and `phone` values become `null`. The rest of the
   JSON (including fields the contract doesn't know yet) stays byte for byte, so Bronze is
   still replayable.
2. **Purge** history: rewrite files that keep deleted rows around (deletion vectors), then
   `VACUUM` files no longer referenced. Delta keeps them for 7 days by default, so the old
   bytes are gone about a week after the request, well inside GDPR's one month.

Both steps are idempotent: running them again changes nothing.
"""

from __future__ import annotations

import re

from pyspark.sql import SparkSession
from pyspark.sql import functions as F

from commissions_pipeline.utils.delta_helpers import delta_table
from commissions_pipeline.utils.tables import is_uc_table, read_delta

# a JSON string value: any escaped character, or anything but a quote or a backslash
# ביטוי רגולרי שמוצא ערך של email או phone בתוך JSON.
PII_VALUE = r'"(email|phone)"\s*:\s*"(?:\\.|[^"\\])*"'
REDACTED = r'"$1":null'


# מוחק רק את שני הערכים. שאר השורה נשארת בדיוק כמו שהיא, ואפשר לעבד אותה מחדש.
def erase_from_bronze(spark: SparkSession, bronze_ref: str, agent_ids: list[str]) -> int:
    """Null email and phone in every raw line that belongs to `agent_ids`. Returns lines changed."""
    ids = "|".join(re.escape(a) for a in sorted(agent_ids))
    has_pii = F.col("_raw").rlike(rf'"agent_id"\s*:\s*"({ids})"') & F.col("_raw").rlike(PII_VALUE)
    lines = read_delta(spark, bronze_ref).filter(has_pii).count()
    if lines:
        delta_table(spark, bronze_ref).update(
            condition=has_pii, set={"_raw": F.regexp_replace("_raw", PII_VALUE, REDACTED)}
        )
    purge_history(spark, bronze_ref)
    return lines


# REORG כותב מחדש קבצים, ו-VACUUM מוחק קבצים שאף אחד לא צריך (אחרי 7 ימים כברירת מחדל).
def purge_history(spark: SparkSession, ref: str) -> None:
    """Physically remove replaced data: rewrite deletion-vector files, then vacuum."""
    name = ref if is_uc_table(ref) else f"delta.`{ref}`"
    spark.sql(f"REORG TABLE {name} APPLY (PURGE)")
    spark.sql(f"VACUUM {name}")
