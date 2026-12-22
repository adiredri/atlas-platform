# מה הקובץ: בדיקות של ממשל הנתונים.
# למה הוא כאן: בודקות את ה-SQL שנוצר בלי צורך ב-Unity Catalog אמיתי.

from commissions_pipeline.contracts.contract import all_contracts
from commissions_pipeline.governance.policies import Layers, governance_sql, pii_map, published_tables, secure_view_sql

L = Layers("ws", "commissions_bronze", "commissions_silver", "commissions_gold")


# כל עמודה אישית ממוסכת.
def test_every_contract_pii_column_is_masked_in_its_serving_view():
    contract_pii = {c.name: c.pii_columns for c in all_contracts() if c.pii_columns}
    masked = pii_map()
    assert masked[("silver", "dim_agent")] == contract_pii["agents"]
    assert masked[("silver", "dim_policy")] == contract_pii["policies"]


# עמודות אחרות עוברות כמו שהן.
def test_view_masks_pii_and_passes_other_columns_through():
    sql = secure_view_sql(L, "silver", "dim_agent", ["agent_id", "email", "tier"])
    assert "`mask_email`(CAST(t.`email` AS STRING)) AS `email`" in sql
    assert "SELECT\n  t.`agent_id`,\n" in sql  # non-PII passes through unmasked
    assert "t.`tier`" in sql


# גם מידע נגזר ממוסך, ושורות מסוננות.
def test_derived_pii_in_gold_is_masked_and_rows_are_filtered_by_agency():
    sql = secure_view_sql(L, "gold", "agent_commission_summary", ["agent_id", "agent_name", "agency_id"])
    assert "`mask_name`(CAST(t.`agent_name` AS STRING))" in sql
    assert "agency_access" in sql and "commissions_admins" in sql


# טבלה בלי סינון לא מקבלת תנאי שורות.
def test_unfiltered_gold_view_has_no_row_predicate():
    sql = secure_view_sql(L, "gold", "payment_run_summary", ["pay_period", "agency_id"])
    assert "WHERE" not in sql


# הפונקציות נוצרות לפני מי שמשתמש בהן.
def test_full_statement_set_is_ordered_functions_first():
    cols = {key: ["agent_id", "agency_id", "agent_name", "email"] for key in published_tables()}
    stmts = governance_sql(L, cols, include_grants=True)
    first_view = next(i for i, s in enumerate(stmts) if s.startswith("CREATE OR REPLACE VIEW"))
    last_fn = max(i for i, s in enumerate(stmts) if s.startswith("CREATE OR REPLACE FUNCTION"))
    assert last_fn < first_view
    assert any("GRANT USE SCHEMA, SELECT ON SCHEMA `ws`.`commissions_serving`" in s for s in stmts)
    # analysts never get the physical layers
    assert not any("commissions_analysts" in s and "commissions_silver" in s for s in stmts)
