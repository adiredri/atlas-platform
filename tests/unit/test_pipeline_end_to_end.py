# מה הקובץ: בדיקה מקצה לקצה (end to end) של כל ה-pipeline.
# למה הוא כאן: מריצה נתונים קטנים דרך כל השכבות ובודקת את התוצאה.

"""End-to-end: generator -> Bronze -> Silver -> Gold on a tiny dataset.

Exercises the orchestrators and every Silver transformation with the same
messy synthetic data the real pipeline sees, and asserts the cross-layer
invariants a reviewer would actually care about.
"""

from datetime import date

import pytest

from commissions_pipeline.aggregations import run_gold
from commissions_pipeline.ingestion import bronze_ingest
from commissions_pipeline.ingestion.generate_synthetic_data import GeneratorConfig, generate, write_all
from commissions_pipeline.transformations import run_silver


# בונה lakehouse שלם פעם אחת לכל הקובץ.
@pytest.fixture(scope="module")
def lakehouse(spark, tmp_path_factory):
    root = tmp_path_factory.mktemp("lakehouse")
    cfg = GeneratorConfig(
        num_agents=30, num_policies=400, years=2, seed=3, end_date=date(2026, 1, 1), output_dir=f"{root}/raw"
    )
    write_all(generate(cfg), cfg.output_dir)
    bronze_ingest.run(spark, f"{root}/raw", f"{root}/bronze")
    run_silver.run(spark, f"{root}/bronze", f"{root}/silver")
    run_gold.run(spark, f"{root}/silver", f"{root}/gold")
    return root


# קורא טבלה.
def _load(spark, path):
    return spark.read.format("delta").load(path)


# עמודות lineage קיימות.
def test_bronze_has_lineage_from_file_metadata(spark, lakehouse):
    df = _load(spark, f"{lakehouse}/bronze/commission_transactions")
    missing = df.filter("_source_file IS NULL OR _source_file = ''").count()
    assert missing == 0
    assert df.select("_source_file").first()[0].endswith(".csv")


# אין כשלי איכות חמורים.
def test_no_error_severity_dq_failures(spark, lakehouse):
    log = _load(spark, f"{lakehouse}/silver/_dq_log")
    assert log.filter("severity = 'error' AND passed = false").count() == 0


# כל chargeback מגיע לסיכום.
def test_every_chargeback_reaches_the_commission_summary(spark, lakehouse):
    cb = _load(spark, f"{lakehouse}/silver/fact_chargebacks").select("agent_id", "pay_period")
    summary = _load(spark, f"{lakehouse}/gold/agent_commission_summary")
    assert cb.distinct().join(summary, ["agent_id", "pay_period"], "left_anti").count() == 0


# שורה נוכחית אחת לכל סוכן.
def test_dim_agent_has_one_current_row_per_agent(spark, lakehouse):
    dim = _load(spark, f"{lakehouse}/silver/dim_agent").filter("is_current = true")
    assert dim.count() == dim.select("agent_id").distinct().count()


# איחורים מסבירים פערים.
def test_late_arrivals_explain_reconciliation_breaks(spark, lakehouse):
    late = _load(spark, f"{lakehouse}/gold/late_adjustments")
    assert late.count() > 0
    recon = _load(spark, f"{lakehouse}/gold/reconciliation_report")
    assert recon.filter("reconciliation_status = 'LATE_ARRIVAL'").count() > 0


# הרצה חוזרת של הכול לא משנה.
def test_rerunning_the_whole_pipeline_is_idempotent(spark, lakehouse):
    tables = ["fact_commission_transactions", "fact_chargebacks", "fact_payments", "dim_policy"]
    before = {t: _load(spark, f"{lakehouse}/silver/{t}").count() for t in tables}

    new_rows = bronze_ingest.run(spark, f"{lakehouse}/raw", f"{lakehouse}/bronze")
    assert all(new_rows[t] == 0 for t in bronze_ingest.INCREMENTAL_TABLES)
    run_silver.run(spark, f"{lakehouse}/bronze", f"{lakehouse}/silver")

    after = {t: _load(spark, f"{lakehouse}/silver/{t}").count() for t in tables}
    assert before == after


# תקין עכשיו, לא עדכני מאוחר יותר.
def test_pipeline_health_reports_ok_now_and_stale_later(spark, lakehouse):
    from datetime import datetime, timedelta, timezone

    from commissions_pipeline.monitoring import health

    now = health.transform(spark, f"{lakehouse}/bronze", f"{lakehouse}/silver")
    statuses = {r["source"]: r["status"] for r in now.collect()}
    assert set(statuses) >= {"commission_transactions", "agents", "payments"}
    assert all(s in ("OK", "WARN", "NO_DATA") for s in statuses.values()), statuses
    assert statuses["payment_events"] == "NO_DATA"  # no gateway delivery in this lakehouse

    later = datetime.now(timezone.utc) + timedelta(days=40)  # past the monthly payroll SLA
    stale = health.transform(spark, f"{lakehouse}/bronze", f"{lakehouse}/silver", now=later)
    assert {r["status"] for r in stale.collect()} == {"STALE", "NO_DATA"}
