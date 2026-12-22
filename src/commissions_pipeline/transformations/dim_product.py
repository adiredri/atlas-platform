# מה הקובץ: ממד המוצרים וממד תוכניות העמלה.
# למה הוא כאן: אלה טבלאות ייחוס שמגדירות כמה עמלה משלמים.
# מה נכנס: bronze products ו-commission_plans.
# מה יוצא: silver dim_product ו-dim_commission_plan.

"""Silver dim_product / dim_commission_plan — reference data, cleaned and deduped."""

from __future__ import annotations

from pyspark.sql import DataFrame, SparkSession

from commissions_pipeline.config import PATHS
from commissions_pipeline.contracts.contract import conform, load_contract
from commissions_pipeline.dq.expectations import Check, not_null, run_checks, unique
from commissions_pipeline.utils.delta_helpers import write_delta
from commissions_pipeline.utils.tables import read_delta, table_ref


# מוצרים: המרה לפי החוזה והסרת כפילויות.
def transform_products(spark: SparkSession, bronze_dir: str = PATHS.bronze) -> DataFrame:
    df = read_delta(spark, table_ref(bronze_dir, "products"))
    return conform(df, load_contract("products")).dropDuplicates(["product_id"])


# תוכניות עמלה: אותו דבר, לפי plan_id.
def transform_commission_plans(spark: SparkSession, bronze_dir: str = PATHS.bronze) -> DataFrame:
    df = read_delta(spark, table_ref(bronze_dir, "commission_plans"))
    return conform(df, load_contract("commission_plans")).dropDuplicates(["plan_id"])


# בדיקות איכות וכתיבה מחדש.
def run(spark: SparkSession, bronze_dir: str = PATHS.bronze, silver_dir: str = PATHS.silver) -> None:
    products = transform_products(spark, bronze_dir)
    run_checks(
        spark,
        products,
        [
            Check("product_id_not_null", "product_id must never be null", not_null("product_id")),
            Check("product_id_unique", "product_id must be unique", unique("product_id")),
        ],
        table_name="dim_product",
        dq_log_path=table_ref(silver_dir, "_dq_log"),
    )
    write_delta(products, table_ref(silver_dir, "dim_product"), mode="overwrite")

    plans = transform_commission_plans(spark, bronze_dir)
    run_checks(
        spark,
        plans,
        [Check("plan_id_not_null", "plan_id must never be null", not_null("plan_id"))],
        table_name="dim_commission_plan",
        dq_log_path=table_ref(silver_dir, "_dq_log"),
    )
    write_delta(plans, table_ref(silver_dir, "dim_commission_plan"), mode="overwrite")
