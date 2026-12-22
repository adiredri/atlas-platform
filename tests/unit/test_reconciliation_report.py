# מה הקובץ: בדיקות של דוח ההתאמה.
# למה הוא כאן: זו הבקרה הכספית המרכזית.

from datetime import date

from commissions_pipeline.aggregations import reconciliation_report


# נתונים עם פערים ידועים.
def _seed(spark, tmp_path):
    gold_dir = f"{tmp_path}/gold"
    silver_dir = f"{tmp_path}/silver"

    calculated = spark.createDataFrame(
        [
            ("AGT001", "Alice Agent", "2025-01", 500.0),  # matches payment exactly
            ("AGT002", "Bob Agent", "2025-01", 300.0),  # off by more than tolerance -> BREAK
            ("AGT003", "Cara Agent", "2025-01", 200.0),  # calculated but never paid
            ("AGT005", "Dan Agent", "2025-01", 140.0),  # 40.0 of it landed after payroll
        ],
        ["agent_id", "agent_name", "pay_period", "net_commission"],
    )
    calculated.write.format("delta").mode("overwrite").save(f"{gold_dir}/agent_commission_summary")

    paid = spark.createDataFrame(
        [
            ("AGT001", "2025-01", 500.0, "Paid"),
            ("AGT002", "2025-01", 350.0, "Paid"),  # $50 discrepancy vs. calculated 300.0
            ("AGT004", "2025-01", 100.0, "Paid"),  # paid but never calculated
            ("AGT005", "2025-01", 100.0, "Paid"),  # paid what had arrived by payday
        ],
        ["agent_id", "pay_period", "net_payment_amount", "payment_status"],
    )
    paid.write.format("delta").mode("overwrite").save(f"{silver_dir}/fact_payments")

    late = spark.createDataFrame(
        [("AGT005", "2025-01", 40.0)], "agent_id string, original_pay_period string, adjustment_amount double"
    )
    late.write.format("delta").mode("overwrite").save(f"{gold_dir}/late_adjustments")

    return silver_dir, gold_dir


# פערים ויתומים מסומנים.
def test_reconciliation_flags_breaks_and_orphans(spark, tmp_path):
    silver_dir, gold_dir = _seed(spark, tmp_path)
    df = reconciliation_report.transform(spark, silver_dir, gold_dir)

    statuses = {r["agent_id"]: r["reconciliation_status"] for r in df.collect()}
    assert statuses["AGT001"] == "MATCHED"
    assert statuses["AGT002"] == "BREAK"
    assert statuses["AGT003"] == "CALCULATED_BUT_NOT_PAID"
    assert statuses["AGT004"] == "PAID_WITHOUT_CALCULATION"
    assert statuses["AGT005"] == "LATE_ARRIVAL"  # explained by late data, not a real break


# הפער הוא שולם פחות חושב.
def test_reconciliation_variance_is_paid_minus_calculated(spark, tmp_path):
    silver_dir, gold_dir = _seed(spark, tmp_path)
    df = reconciliation_report.transform(spark, silver_dir, gold_dir)

    row = df.filter("agent_id = 'AGT002'").collect()[0]
    assert round(row["variance"], 2) == 50.0


# חודש שעוד לא הגיע מועדו אינו פער.
def test_unpaid_month_is_not_due_until_payment_day(spark, tmp_path):
    silver_dir, gold_dir = _seed(spark, tmp_path)

    def status(as_of, agent):
        df = reconciliation_report.transform(spark, silver_dir, gold_dir, as_of)
        return df.filter(f"agent_id = '{agent}'").first()["reconciliation_status"]

    assert status(date(2025, 2, 4), "AGT003") == "NOT_DUE"
    assert status(date(2025, 2, 5), "AGT003") == "CALCULATED_BUT_NOT_PAID"
    assert status(date(2025, 1, 15), "AGT002") == "BREAK"  # a premature payment is still a break
