# מה הקובץ: דירוג הסוכנים לפי עמלה נטו ב-12 החודשים האחרונים.
# למה הוא כאן: דירוג כלל-חברתי, בלי להעביר את כל השורות למחשב אחד.
# מה נכנס: gold agent_commission_summary.
# מה יוצא: gold agent_leaderboard.

"""Gold agent_leaderboard: trailing-12-month agent ranking by net commission.

A company-wide rank needs a total order. The obvious `Window.orderBy(...)` with no
`partitionBy` gets one by moving every row to a single task, which stops scaling (and Spark
warns about it). `global_rank` gets the same `RANK()` result while each task only ranks one
slice of the value range: rank = rows in all higher slices + rank inside the slice.
"""

from __future__ import annotations

from pyspark.sql import DataFrame, SparkSession
from pyspark.sql import functions as F
from pyspark.sql.window import Window

from commissions_pipeline.config import PATHS
from commissions_pipeline.utils.delta_helpers import write_delta
from commissions_pipeline.utils.tables import read_delta, table_ref


# דירוג בחלוקה לפלחים: כל מחשב מדרג חלק, ואז מוסיפים את מספר השורות שמעליו.
# זו שאלת ראיון טובה: Window בלי partition מעביר הכול לפרטישן אחד ולא מתרחב.
def global_rank(df: DataFrame, col: str, slices: int = 16) -> DataFrame:
    """`RANK()` over `col` descending, without a single-partition window.

    1. Cut the value range into `slices` slices at approximate quantiles. Equal values always
       fall in the same slice, so ties keep the same rank.
    2. Count the rows per slice (at most `slices` numbers, safe to collect to the driver) and
       turn the counts into offsets: how many rows rank above each slice.
    3. Rank inside each slice, in parallel, and add the slice's offset.

    The quantiles only decide how evenly the work is split, never the result.
    """
    # approxQuantile: נקודות חיתוך משוערות. הן משפיעות רק על חלוקת העבודה, לא על התוצאה.
    quantiles = [i / slices for i in range(1, slices)]
    cuts = sorted(set(df.approxQuantile(col, quantiles, 0.01)))
    # slice 0 holds the highest values: a row's slice is the number of cuts above it
    above = [F.when(F.col(col) <= F.lit(c), 1).otherwise(0) for c in cuts]
    sliced = df.withColumn("_slice", sum(above, F.lit(0)))

    # כמה שורות בכל פלח, כדי לחשב את ההיסט (offset) של כל אחד.
    sizes = {r["_slice"]: r["count"] for r in sliced.groupBy("_slice").count().collect()}
    offset, offsets = 0, []
    for i in range(len(cuts) + 1):
        offsets.append(F.lit(offset))
        offset += sizes.get(i, 0)

    # הדירוג בתוך הפלח ועוד ההיסט.
    w = Window.partitionBy("_slice").orderBy(F.col(col).desc())
    rank = F.element_at(F.array(*offsets), F.col("_slice") + 1) + F.rank().over(w)
    return sliced.withColumn("rank", rank.cast("int")).drop("_slice")


# חלון של 12 חודשים אחורה מהתקופה האחרונה, וסיכום לכל סוכן.
def transform(spark: SparkSession, gold_dir: str = PATHS.gold) -> DataFrame:
    summary = read_delta(spark, table_ref(gold_dir, "agent_commission_summary"))

    max_period = summary.agg(F.max("pay_period")).collect()[0][0]
    trailing_12 = summary.filter(
        F.col("pay_period") >= F.date_format(F.add_months(F.to_date(F.lit(max_period + "-01")), -11), "yyyy-MM")
    )

    totals = trailing_12.groupBy("agent_id", "agent_name", "agency_id", "tier").agg(
        F.sum("gross_commission").alias("trailing_12mo_gross_commission"),
        F.sum("net_commission").alias("trailing_12mo_net_commission"),
        F.sum("chargeback_deductions").alias("trailing_12mo_chargebacks"),
    )

    return global_rank(totals, "trailing_12mo_net_commission")


def run(spark: SparkSession, gold_dir: str = PATHS.gold) -> DataFrame:
    df = transform(spark, gold_dir)
    write_delta(df, table_ref(gold_dir, "agent_leaderboard"), mode="overwrite")
    return df
