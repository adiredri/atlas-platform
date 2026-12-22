# מה הקובץ: בדיקות של חיישן ההגעה.
# למה הוא כאן: מוודאות מתי המשימה נכשלת ומתי רק מזהירה.

"""Arrival sensor and run-date handling: pure Python, no Spark."""

from datetime import UTC, date, datetime

import pytest

from commissions_pipeline.orchestration import check_sources as cs
from commissions_pipeline.sources.layout import SOURCES


# יוצר משלוחים מדומים.
def _deliver(root, run_date, names):
    for s in SOURCES:
        if s.name in names:
            folder = root / s.folder.format(d=run_date.isoformat())
            folder.mkdir(parents=True, exist_ok=True)
            (folder / "_SUCCESS").write_text("")


# הכול הגיע.
def test_all_delivered(tmp_path):
    d = date(2026, 12, 14)
    _deliver(tmp_path, d, {s.name for s in SOURCES})
    assert {r["status"] for r in cs.check(str(tmp_path), d)} == {"ARRIVED"}


# מקור קריטי חסר: כשל.
def test_missing_critical_fails_the_task(tmp_path):
    d = date(2026, 12, 14)
    _deliver(tmp_path, d, {"policy_admin", "crm_cdc", "fx_vendor"})
    with pytest.raises(SystemExit):
        cs.main(["--landing-dir", str(tmp_path), "--run-date", d.isoformat()])


# מקור אופציונלי חסר: אזהרה.
def test_missing_optional_only_warns(tmp_path):
    d = date(2026, 12, 14)
    _deliver(tmp_path, d, {"policy_admin", "payment_gateway", "fx_vendor"})
    status = {r["source"]: r["status"] for r in cs.check(str(tmp_path), d)}
    assert status["crm_cdc"] == "MISSING_OPTIONAL"
    cs.main(["--landing-dir", str(tmp_path), "--run-date", d.isoformat()])  # no exit


# בסוף שבוע אין שערים וזה תקין.
def test_no_fx_file_at_the_weekend_is_normal(tmp_path):
    saturday = date(2026, 12, 12)
    status = {r["source"]: r["status"] for r in cs.check(str(tmp_path), saturday)}
    assert status["fx_vendor"] == "NOT_EXPECTED"


# התאריך לפי ישראל.
def test_run_date_defaults_to_israel_today_not_utc():
    # 23:30 UTC on Dec 14 is already 01:30 on Dec 15 in Israel
    now = datetime(2026, 12, 14, 23, 30, tzinfo=UTC)
    assert cs.resolve_run_date("", now) == date(2026, 12, 15)


# תאריך עתידי נדחה.
def test_future_run_date_is_refused():
    now = datetime(2026, 12, 14, 12, 0, tzinfo=UTC)
    with pytest.raises(ValueError, match="future"):
        cs.resolve_run_date("2026-12-20", now)
