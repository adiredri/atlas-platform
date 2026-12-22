# מה הקובץ: בדיקות של טבלאות Gold.
# למה הוא כאן: אלה המספרים שהעסק רואה.

from commissions_pipeline.aggregations import agent_leaderboard, chargeback_exposure, payment_run_summary


# הדירוג לפי נטו ב-12 חודשים.
def test_leaderboard_uses_trailing_12_months_and_ranks_by_net(spark, tmp_path):
    gold = f"{tmp_path}/gold"
    spark.createDataFrame(
        [
            ("AGT1", "Ann", "AGY1", "Gold", "2024-01", 9999.0, 9999.0, 0.0),  # outside window
            ("AGT1", "Ann", "AGY1", "Gold", "2025-06", 100.0, 100.0, 0.0),
            ("AGT2", "Bo", "AGY1", "Silver", "2025-12", 300.0, 250.0, -50.0),
        ],
        "agent_id string, agent_name string, agency_id string, tier string, pay_period string, "
        "gross_commission double, net_commission double, chargeback_deductions double",
    ).write.format("delta").save(f"{gold}/agent_commission_summary")

    rows = {r["agent_id"]: r for r in agent_leaderboard.transform(spark, gold).collect()}
    assert rows["AGT1"]["trailing_12mo_net_commission"] == 100.0
    assert rows["AGT2"]["rank"] == 1 and rows["AGT1"]["rank"] == 2


# שיעור הסיכון והדגל.
def test_chargeback_exposure_rate_and_risk_flag(spark, tmp_path):
    silver = f"{tmp_path}/silver"
    spark.createDataFrame(
        [("T1", "AGT1", "New Business", 100.0), ("T2", "AGT2", "New Business", 100.0)],
        ["transaction_id", "agent_id", "transaction_type", "commission_amount"],
    ).write.format("delta").save(f"{silver}/fact_commission_transactions")
    spark.createDataFrame(
        [("C1", "AGT1", -40.0), ("C2", "AGT2", -10.0)], ["chargeback_id", "agent_id", "chargeback_amount"]
    ).write.format("delta").save(f"{silver}/fact_chargebacks")
    spark.createDataFrame(
        [("AGT1", "A", "L", "AGY1", "Gold", True), ("AGT2", "B", "K", "AGY1", "Gold", True)],
        ["agent_id", "first_name", "last_name", "agency_id", "tier", "is_current"],
    ).write.format("delta").save(f"{silver}/dim_agent")

    rows = {r["agent_id"]: r for r in chargeback_exposure.transform(spark, silver).collect()}
    assert rows["AGT1"]["chargeback_rate"] == 0.4 and rows["AGT1"]["is_high_risk"]
    assert rows["AGT2"]["chargeback_rate"] == 0.1 and not rows["AGT2"]["is_high_risk"]


# ספירת תשלומים מעוכבים ונכשלים.
def test_payment_run_summary_counts_held_and_failed(spark, tmp_path):
    silver = f"{tmp_path}/silver"
    spark.createDataFrame(
        [
            ("P1", "AGT1", "2025-01", 100.0, 0.0, 100.0, "Paid"),
            ("P2", "AGT2", "2025-01", 50.0, -600.0, -550.0, "Held"),
            ("P3", "AGT3", "2025-01", 70.0, 0.0, 70.0, "Failed"),
        ],
        "payment_id string, agent_id string, pay_period string, gross_commission double, "
        "chargeback_deductions double, net_payment_amount double, payment_status string",
    ).write.format("delta").save(f"{silver}/fact_payments")
    spark.createDataFrame(
        [("AGT1", "AGY1", True), ("AGT2", "AGY1", True), ("AGT3", "AGY1", True)],
        ["agent_id", "agency_id", "is_current"],
    ).write.format("delta").save(f"{silver}/dim_agent")
    spark.createDataFrame([("AGY1", "Acme", "North")], ["agency_id", "agency_name", "region"]).write.format(
        "delta"
    ).save(f"{silver}/dim_agency")

    r = payment_run_summary.transform(spark, silver).collect()[0]
    assert (r["num_payments"], r["num_held"], r["num_failed"]) == (3, 1, 1)
    assert r["total_net_paid"] == -380.0
