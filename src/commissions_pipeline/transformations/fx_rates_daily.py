# מה הקובץ: שער דולר רשמי אחד לכל מטבע וליום.
# למה הוא כאן: שני ספקים מספקים שערים, וצריך כלל הכרעה (survivorship).
# מה נכנס: bronze fx_rates.
# מה יוצא: silver fx_rates_daily.
# הכלל: ספק הגזברות קובע, וה-API משמש רק בימים שהוא חסר.

"""Silver fx_rates_daily: one official USD rate per currency per publication date.

Two providers feed Bronze (ADR 0014). Survivorship rule: the treasury vendor's rate is the
official one (it's what finance books with); the ECB API rate is used only for days the
vendor didn't publish. When both exist, the divergence between them is kept and checked:
two providers disagreeing by more than a couple of percent means one of them is wrong.
"""

from __future__ import annotations

from pyspark.sql import DataFrame, SparkSession
from pyspark.sql import functions as F
from pyspark.sql.window import Window

from commissions_pipeline.dq.expectations import Check, positive, run_checks
from commissions_pipeline.utils.delta_helpers import table_exists, write_delta
from commissions_pipeline.utils.tables import read_delta, table_ref

# עדיפות הספקים וסף הפער המותר ביניהם.
TABLE = "fx_rates_daily"
PROVIDER_PRIORITY = {"treasury_vendor": 1, "ecb_api": 2}
MAX_PROVIDER_DIVERGENCE = 0.02


# לכל ספק לוקחים את הגרסה האחרונה, ואז בוחרים שער אחד.
def build(bronze_fx: DataFrame) -> DataFrame:
    latest = Window.partitionBy("rate_date", "quote_currency", "provider").orderBy(F.col("_ingested_at").desc())
    rates = bronze_fx.withColumn("_rn", F.row_number().over(latest)).filter("_rn = 1").drop("_rn")
    by_provider = rates.groupBy("rate_date", "quote_currency").agg(
        F.max(F.when(F.col("provider") == "treasury_vendor", F.col("rate"))).alias("vendor_rate"),
        F.max(F.when(F.col("provider") == "ecb_api", F.col("rate"))).alias("api_rate"),
        F.max("_ingested_at").alias("_bronze_ingested_at"),
    )
    return by_provider.select(
        "rate_date",
        F.lit("USD").alias("base_currency"),
        "quote_currency",
        F.coalesce("vendor_rate", "api_rate").alias("rate"),
        F.when(F.col("vendor_rate").isNotNull(), F.lit("treasury_vendor"))
        .otherwise(F.lit("ecb_api"))
        .alias("provider"),
        "vendor_rate",
        "api_rate",
        F.round(F.abs(F.col("vendor_rate") / F.col("api_rate") - 1), 6).alias("provider_divergence"),
        "_bronze_ingested_at",
    )


# בדיקות: שער חיובי, ואזהרה אם שני הספקים חלוקים ביותר מ-2 אחוזים.
def run(spark: SparkSession, bronze_dir: str, silver_dir: str) -> DataFrame | None:
    src = table_ref(bronze_dir, "fx_rates")
    if not table_exists(spark, src):
        print("fx_rates: no Bronze table yet, skipping")
        return None
    df = build(read_delta(spark, src))
    run_checks(
        spark,
        df,
        [
            Check("rate_positive", "an exchange rate must be > 0", positive("rate")),
            Check(
                "providers_agree",
                f"vendor and ECB rates differ by at most {MAX_PROVIDER_DIVERGENCE:.0%}",
                lambda d: d.filter(F.col("provider_divergence") > MAX_PROVIDER_DIVERGENCE),
                severity="warn",
            ),
        ],
        table_name=TABLE,
        dq_log_path=table_ref(silver_dir, "_dq_log"),
    )
    # Small reference table: a full rebuild is simpler than a merge and always consistent.
    write_delta(df, table_ref(silver_dir, TABLE), mode="overwrite")
    return df


# as-of join: מצרפים לכל שורה את השער האחרון שפורסם עד התאריך שלה.
# בלי זה, גביה של שבת הייתה נשארת בלי שער.
def as_of_rates(fx: DataFrame, facts: DataFrame, date_col: str, currency_col: str) -> DataFrame:
    """Attach to every fact row the latest rate published on or before its date.

    Weekends and holidays have no publication, so an exact-date join would drop Saturday's
    collections. USD rows get rate 1. Rows with no rate at all keep NULLs (DQ catches them).
    """
    keyed = facts.withColumn("_row_id", F.monotonically_increasing_id())
    cands = keyed.alias("f").join(
        fx.alias("r"),
        (F.col(f"f.{currency_col}") == F.col("r.quote_currency")) & (F.col("r.rate_date") <= F.col(f"f.{date_col}")),
        "left",
    )
    pick = Window.partitionBy("_row_id").orderBy(F.col("r.rate_date").desc_nulls_last())
    best = (
        cands.withColumn("_rn", F.row_number().over(pick))
        .filter("_rn = 1")
        .select(
            "f.*",
            F.col("r.rate").alias("_rate"),
            F.col("r.rate_date").alias("_rate_date"),
            F.col("r.provider").alias("_provider"),
        )
    )
    usd = F.col(currency_col) == "USD"
    return best.select(
        *[c for c in facts.columns],
        F.when(usd, F.lit(1.0)).otherwise(F.col("_rate")).alias("fx_rate"),
        F.when(usd, F.col(date_col)).otherwise(F.col("_rate_date")).alias("fx_rate_date"),
        F.when(usd, F.lit("identity")).otherwise(F.col("_provider")).alias("fx_provider"),
    ).withColumn("fx_age_days", F.datediff(F.col(date_col), F.col("fx_rate_date")))
