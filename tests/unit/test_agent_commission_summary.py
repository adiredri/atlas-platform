# מה הקובץ: בדיקות של טבלת העמלות המרכזית.
# למה הוא כאן: טעות כאן היא תשלום לא נכון לסוכן.

from commissions_pipeline.aggregations import agent_commission_summary


# בונה נתוני Silver קטנים ומדויקים לבדיקה.
def _seed(spark, tmp_path) -> str:
    silver = f"{tmp_path}/silver"
    spark.createDataFrame(
        [
            ("T1", "AGT1", "New Business", 100.0, "2025-01"),
            ("T2", "AGT1", "Renewal", 50.0, "2025-01"),
            ("T3", "AGT1", "Override", 10.0, "2025-01"),
            ("T4", "AGT2", "New Business", 200.0, "2025-01"),
        ],
        ["transaction_id", "agent_id", "transaction_type", "commission_amount", "pay_period"],
    ).write.format("delta").save(f"{silver}/fact_commission_transactions")
    spark.createDataFrame(
        [
            ("C1", "AGT1", -30.0, "2025-01"),
            # AGT2 has a chargeback in a month where they wrote no business at all
            ("C2", "AGT2", -80.0, "2025-03"),
        ],
        ["chargeback_id", "agent_id", "chargeback_amount", "pay_period"],
    ).write.format("delta").save(f"{silver}/fact_chargebacks")
    spark.createDataFrame(
        [
            ("AGT1", "Ann", "Lee", "AGY1", "Gold", "Active", True),
            ("AGT2", "Bo", "Kim", "AGY1", "Silver", "Active", True),
        ],
        ["agent_id", "first_name", "last_name", "agency_id", "tier", "agent_status", "is_current"],
    ).write.format("delta").save(f"{silver}/dim_agent")
    return silver


# מריץ את הטרנספורמציה ומחזיר שורות לפי מפתח.
def _rows(spark, tmp_path):
    df = agent_commission_summary.transform(spark, _seed(spark, tmp_path))
    return {(r["agent_id"], r["pay_period"]): r for r in df.collect()}


# ברוטו ונטו מחושבים נכון.
def test_gross_and_net_commission(spark, tmp_path):
    r = _rows(spark, tmp_path)[("AGT1", "2025-01")]
    assert r["gross_commission"] == 160.0
    assert r["chargeback_deductions"] == -30.0
    assert r["net_commission"] == 130.0
    assert r["agent_name"] == "Ann Lee"


# החזר בחודש בלי מכירות לא נעלם (לכן ה-join הוא full_outer).
def test_chargeback_in_a_month_without_sales_is_not_dropped(spark, tmp_path):
    """Regression: a LEFT join used to drop this row, overstating what AGT2 is owed."""
    r = _rows(spark, tmp_path)[("AGT2", "2025-03")]
    assert r["gross_commission"] == 0.0
    assert r["net_commission"] == -80.0
    assert r["agent_name"] == "Bo Kim"
