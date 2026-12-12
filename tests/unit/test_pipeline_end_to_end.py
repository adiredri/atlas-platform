"""End-to-end: generator -> Bronze -> Silver -> Gold on a tiny dataset.

Exercises the orchestrators and every Silver transformation with the same
messy synthetic data the real pipeline sees, and asserts the cross-layer
invariants a reviewer would actually care about.
"""

from datetime import date

import pytest

from commissions_pipeline.aggregations import run_gold
from commissions_pipeline.ingestion import bronze_ingest
from commissions_pipeline.ingestion.generate_synthetic_data import (
    GeneratorConfig,
    generate,
    write_all,
)
from commissions_pipeline.transformations import run_silver


@pytest.fixture(scope="module")
def lakehouse(spark, tmp_path_factory):
    root = tmp_path_factory.mktemp("lakehouse")
    cfg = GeneratorConfig(
        num_agents=30,
        num_policies=400,
        years=2,
        seed=3,
        end_date=date(2026, 1, 1),
        output_dir=f"{root}/raw",
    )
    write_all(generate(cfg), cfg.output_dir)
    bronze_ingest.run(spark, f"{root}/raw", f"{root}/bronze")
    run_silver.run(spark, f"{root}/bronze", f"{root}/silver")
    run_gold.run(spark, f"{root}/silver", f"{root}/gold")
    return root


def _load(spark, path):
    return spark.read.format("delta").load(path)


def test_bronze_has_lineage_from_file_metadata(spark, lakehouse):
    df = _load(spark, f"{lakehouse}/bronze/commission_transactions")
    missing = df.filter("_source_file IS NULL OR _source_file = ''").count()
    assert missing == 0
    assert df.select("_source_file").first()[0].endswith(".csv")


def test_no_error_severity_dq_failures(spark, lakehouse):
    log = _load(spark, f"{lakehouse}/silver/_dq_log")
    assert log.filter("severity = 'error' AND passed = false").count() == 0


def test_every_chargeback_reaches_the_commission_summary(spark, lakehouse):
    cb = _load(spark, f"{lakehouse}/silver/fact_chargebacks").select("agent_id", "pay_period")
    summary = _load(spark, f"{lakehouse}/gold/agent_commission_summary")
    assert cb.distinct().join(summary, ["agent_id", "pay_period"], "left_anti").count() == 0


def test_dim_agent_has_one_current_row_per_agent(spark, lakehouse):
    dim = _load(spark, f"{lakehouse}/silver/dim_agent").filter("is_current = true")
    assert dim.count() == dim.select("agent_id").distinct().count()
