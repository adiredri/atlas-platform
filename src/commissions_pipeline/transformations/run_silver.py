# מה הקובץ: מנצח התזמורת של שכבת Silver.
# למה הוא כאן: מריץ את כל הטרנספורמציות בסדר הנכון.
# מה נכנס: טבלאות Bronze.
# מה יוצא: כל טבלאות Silver.

"""Orchestrates the full Bronze -> Silver transformation layer."""

from __future__ import annotations

import argparse

from pyspark.sql import SparkSession

from commissions_pipeline.config import PATHS
from commissions_pipeline.transformations import (
    dim_agency,
    dim_agent,
    dim_agent_crm,
    dim_policy,
    dim_product,
    fact_chargebacks,
    fact_commission_transactions,
    fact_payments,
    fact_premium_collections,
    fx_rates_daily,
)
from commissions_pipeline.utils.spark_session import get_spark


# קודם הממדים (dimensions, טבלאות תיאור), אחר כך העובדות (facts, טבלאות אירועים).
# שערי המטבע לפני הגביות, כי הגביות מתומחרות לפיהם.
def run(
    spark: SparkSession, bronze_dir: str = PATHS.bronze, silver_dir: str = PATHS.silver, full_refresh: bool = False
) -> None:
    # Reference dimensions are full snapshots: always rebuilt from the latest Bronze snapshot.
    dim_agency.run(spark, bronze_dir, silver_dir)
    dim_agent.run(spark, bronze_dir, silver_dir)
    dim_product.run(spark, bronze_dir, silver_dir)
    # Transactional tables are incremental (watermark + merge) unless full_refresh.
    dim_policy.run(spark, bronze_dir, silver_dir, full_refresh)
    fact_commission_transactions.run(spark, bronze_dir, silver_dir, full_refresh)
    fact_chargebacks.run(spark, bronze_dir, silver_dir, full_refresh)
    fact_payments.run(spark, bronze_dir, silver_dir, full_refresh)
    # Multi-source feeds (ADR 0012). FX first: collections are priced with it.
    fx_rates_daily.run(spark, bronze_dir, silver_dir)
    fact_premium_collections.run(spark, bronze_dir, silver_dir, full_refresh)
    dim_agent_crm.run(spark, bronze_dir, silver_dir)


# --full-refresh בונה את Silver מחדש מכל ה-Bronze, למשל אחרי תיקון באג.
def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bronze-dir", default=PATHS.bronze)
    parser.add_argument("--silver-dir", default=PATHS.silver)
    parser.add_argument(
        "--full-refresh",
        action="store_true",
        help="rebuild Silver from all of Bronze instead of only new rows (backfill / bug fix)",
    )
    args = parser.parse_args(argv)

    spark = get_spark("silver-transform")
    run(spark, args.bronze_dir, args.silver_dir, args.full_refresh)
    print(f"Silver layer written to {args.silver_dir}")


if __name__ == "__main__":
    main()
