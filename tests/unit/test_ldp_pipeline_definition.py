# מה הקובץ: בדיקות של הגדרת ה-pipeline ההצהרתי.
# למה הוא כאן: אין Databricks בבדיקות, ולכן מחליפים את ה-API באובייקט שרק מקליט.

"""Static check of the Lakeflow Declarative Pipeline definition.

The pipeline only runs on Databricks, so here a stub `pyspark.pipelines` module records
what the file declares. This catches import errors, typos in table names and drift
between the job and the declarative version without a workspace.
"""

import runpy
import sys
import types
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


# מודול מדומה (mock) שזוכר מה הוגדר.
class _Recorder(types.ModuleType):
    def __init__(self):
        super().__init__("pyspark.pipelines")
        self.datasets: dict[str, str] = {}
        self.cdc_flows: list[dict] = []
        self.expectations: list[str] = []

    def _dataset(self, kind):
        def decorator_factory(name=None, **_):
            def register(fn):
                self.datasets[name or fn.__name__] = kind
                return fn

            return register

        return decorator_factory

    def __getattr__(self, attr):
        if attr in ("table", "materialized_view", "temporary_view"):
            return self._dataset(attr)
        if attr.startswith("expect"):

            def expect(*args, **_):
                self.expectations.append(attr)
                return lambda fn: fn

            return expect
        raise AttributeError(attr)

    def create_streaming_table(self, name, **_):
        self.datasets[name] = "streaming_table"

    def create_auto_cdc_flow(self, **kwargs):
        self.cdc_flows.append(kwargs)


# הגדרות מדומות.
class _Conf:
    def get(self, key):
        return {
            "commissions.src_path": str(ROOT / "src"),
            "commissions.landing_path": "/Volumes/c/s/landing/raw",
            "commissions.target": "c.commissions_ldp",
        }[key]


# טוען את קובץ ה-pipeline עם המודול המדומה.
def _load(monkeypatch):
    # building Column expressions (F.struct) at import needs a live session: the `spark`
    # fixture provides one
    dp = _Recorder()
    monkeypatch.setitem(sys.modules, "pyspark.pipelines", dp)
    import pyspark

    monkeypatch.setattr(pyspark, "pipelines", dp, raising=False)
    runpy.run_path(
        str(ROOT / "pipelines" / "commissions_ldp.py"), init_globals={"spark": types.SimpleNamespace(conf=_Conf())}
    )
    return dp


# כל השכבות מוגדרות.
def test_pipeline_declares_every_layer(spark, monkeypatch):
    dp = _load(monkeypatch)
    expected = {
        "bronze_commission_transactions": "table",
        "bronze_agents": "materialized_view",
        "fact_commission_transactions": "streaming_table",
        "fact_chargebacks": "streaming_table",
        "fact_payments": "streaming_table",
        "dim_policy": "streaming_table",
        "quarantine_fact_commission_transactions": "table",
        "dim_agent": "materialized_view",
        "dim_agency": "materialized_view",
        "agent_commission_summary": "materialized_view",
        "late_adjustments": "materialized_view",
        "reconciliation_report": "materialized_view",
    }
    for name, kind in expected.items():
        assert dp.datasets.get(name) == kind, name


# מפתחות ה-CDC הם אלה שבחוזה.
def test_cdc_flows_use_contract_primary_keys(spark, monkeypatch):
    dp = _load(monkeypatch)
    keys = {f["target"]: f["keys"] for f in dp.cdc_flows}
    assert keys["fact_commission_transactions"] == ["transaction_id"]
    assert keys["dim_policy"] == ["policy_id"]
    assert all(f["stored_as_scd_type"] == 1 for f in dp.cdc_flows)
    assert "expect_all_or_drop" in dp.expectations
