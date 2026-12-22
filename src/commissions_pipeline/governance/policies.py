# מה הקובץ: governance (ממשל נתונים) ב-Unity Catalog, שנוצר אוטומטית מחוזי הנתונים.
# למה הוא כאן: אף אחד לא מתחזק ידנית רשימת עמודות אישיות. החוזה מצהיר, והקוד מיישם.
# מה נכנס: החוזים ושמות הסכמות.
# מה יוצא: פונקציות מיסוך, views מאובטחים, תגיות ואופציונלית הרשאות (GRANT).
# view (תצוגה): שאילתה שמורה שנראית כמו טבלה, ומציגה רק את מה שמותר.

"""Unity Catalog governance, generated from the data contracts.

Nobody hand-maintains a list of PII columns: the contracts declare them (`pii:` on a
column), and this module turns that into Unity Catalog objects:

* **Secure serving views** in the `commissions_serving` schema, one per published table.
  PII columns are wrapped in mask functions (clear text only for the `pii_readers` group),
  and agency-level Gold views get a row predicate driven by the `agency_access` table
  (group -> agency), so access is data, not code. Analysts are granted the serving schema
  only; the physical Bronze/Silver/Gold tables stay engineer-only. ADR 0010 explains why
  views rather than table-level masks: the pipeline relies on Delta MERGE APIs and time
  travel, which table-level row filters / column masks restrict.
* **Tags and comments**: PII class, owner and freshness SLA become UC tags on the physical
  tables, searchable in Catalog Explorer and usable for audits.
* **Grants** (optional: the groups must exist first).

PII also *propagates*: Gold `agent_name` is built from first and last name, so it is masked
too (see DERIVED_PII). Forgetting derived columns is the classic governance gap.

Runs as the `apply_governance` job task. Locally, `--dry-run` prints the SQL.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass

from commissions_pipeline.contracts.contract import load_contract

# קבוצות המשתמשים. רק pii_readers רואים מידע אישי בגלוי.
PII_READERS = "pii_readers"
ADMINS = "commissions_admins"
ANALYSTS = "commissions_analysts"
ENGINEERS = "data-engineers"

# source contract -> Silver table that carries its columns
# איזו טבלת Silver נבנית מכל חוזה.
SILVER_TABLE_FOR_SOURCE = {
    "agents": "dim_agent",
    "policies": "dim_policy",
    "agencies": "dim_agency",
    "commission_transactions": "fact_commission_transactions",
    "chargebacks": "fact_chargebacks",
    "payments": "fact_payments",
    "payment_events": "fact_premium_collections",
    "crm_agent_cdc": "dim_agent_crm",
    "fx_rates": "fx_rates_daily",
}

# PII that is *derived* downstream and visible in no contract: table -> {column: class}
# מידע אישי נגזר: שם שנבנה ב-Gold הוא עדיין מידע אישי. זה פער קלאסי.
DERIVED_PII = {
    "agent_commission_summary": {"agent_name": "name"},
    "chargeback_exposure": {"agent_name": "name"},
    "agent_leaderboard": {"agent_name": "name"},
    "reconciliation_report": {"agent_name": "name"},
    "agent_golden_record": {"first_name": "name", "last_name": "name", "email": "email", "phone": "phone"},
}

# טבלאות ה-Gold שמקבלות view.
GOLD_TABLES = [
    "agent_commission_summary",
    "payment_run_summary",
    "chargeback_exposure",
    "agent_leaderboard",
    "late_adjustments",
    "reconciliation_report",
    "premium_collection_recon",
    "agent_golden_record",
    "agent_master_conflicts",
]

# Gold tables that carry agency_id and are filtered per agency
# טבלאות שמסוננות לפי סוכנות (row-level security, הרשאה ברמת שורה).
ROW_FILTERED_GOLD = {"agent_commission_summary", "chargeback_exposure", "agent_leaderboard"}

# איך נראה כל סוג מידע למי שאין לו הרשאה. hash (גיבוב) מאפשר עדיין לחבר בין טבלאות.
MASK_EXPRESSIONS = {
    # pii class -> what readers outside PII_READERS see, as SQL over `v`
    "email": "regexp_replace(v, '^[^@]+', '****')",
    "name": "concat(left(v, 1), '****')",
    "government_id": "concat('****', right(v, 2))",
    "customer_id": "sha2(v, 256)",  # pseudonymised: still joinable, not reversible
    "phone": "concat('***-***-', right(v, 4))",
}


# שמות הקטלוג והסכמות.
@dataclass(frozen=True)
class Layers:
    catalog: str
    bronze: str
    silver: str
    gold: str
    serving: str = "commissions_serving"

    def fq(self, schema: str, obj: str) -> str:
        return f"`{self.catalog}`.`{schema}`.`{obj}`"

    def schema_of(self, layer: str) -> str:
        return {"bronze": self.bronze, "silver": self.silver, "gold": self.gold}[layer]


# מפה של כל טבלה אל העמודות האישיות שלה.
def pii_map() -> dict[tuple[str, str], dict[str, str]]:
    """(layer, table) -> {column: pii class} for every published table holding PII."""
    out: dict[tuple[str, str], dict[str, str]] = {}
    for source, table in SILVER_TABLE_FOR_SOURCE.items():
        pii = load_contract(source).pii_columns
        if pii:
            out[("silver", table)] = dict(pii)
    for table, mapping in DERIVED_PII.items():
        out[("gold", table)] = dict(mapping)
    return out


# כל הטבלאות שמקבלות view להגשה (serving).
def published_tables() -> list[tuple[str, str]]:
    """Every (layer, table) that gets a serving view."""
    return [("silver", t) for t in SILVER_TABLE_FOR_SOURCE.values()] + [("gold", t) for t in GOLD_TABLES]


# יוצר את פונקציות המיסוך ב-SQL.
def mask_function_sql(layers: Layers) -> list[str]:
    out = []
    for pii_class, expr in MASK_EXPRESSIONS.items():
        fn = layers.fq(layers.serving, f"mask_{pii_class}")
        out.append(
            f"CREATE OR REPLACE FUNCTION {fn}(v STRING) RETURNS STRING "
            f"COMMENT 'Masks {pii_class} PII unless the reader is in {PII_READERS}' "
            f"RETURN CASE WHEN is_account_group_member('{PII_READERS}') THEN v ELSE {expr} END"
        )
    return out


# טבלה שקובעת איזו קבוצה רואה איזו סוכנות. ההרשאה היא נתון ולא קוד.
def access_table_sql(layers: Layers) -> list[str]:
    access = layers.fq(layers.serving, "agency_access")
    return [
        f"CREATE TABLE IF NOT EXISTS {access} (group_name STRING, agency_id STRING) "
        "COMMENT 'Which account group may see which agency (row-level security as data)'"
    ]


# view לטבלה אחת: עמודות אישיות ממוסכות, ושורות מסוננות לפי סוכנות.
def secure_view_sql(layers: Layers, layer: str, table: str, columns: list[str]) -> str:
    """A serving view over one physical table: PII masked, agency rows filtered."""
    pii = pii_map().get((layer, table), {})
    select = ",\n  ".join(
        (f"{layers.fq(layers.serving, 'mask_' + pii[c])}(CAST(t.`{c}` AS STRING)) AS `{c}`" if c in pii else f"t.`{c}`")
        for c in columns
    )
    where = ""
    if layer == "gold" and table in ROW_FILTERED_GOLD and "agency_id" in columns:
        access = layers.fq(layers.serving, "agency_access")
        where = (
            f"\nWHERE is_account_group_member('{ADMINS}') OR EXISTS ("
            f"SELECT 1 FROM {access} a WHERE a.agency_id = t.agency_id "
            "AND is_account_group_member(a.group_name))"
        )
    source = layers.fq(layers.schema_of(layer), table)
    view = layers.fq(layers.serving, f"{layer}_{table}")
    return (
        f"CREATE OR REPLACE VIEW {view} "
        f"COMMENT 'Governed view of {layer}.{table}: PII masked, agency-filtered' AS\n"
        f"SELECT\n  {select}\nFROM {source} t{where}"
    )


# תגיות והערות בקטלוג: סוג המידע, הבעלים וה-SLA.
def tag_sql(layers: Layers) -> list[str]:
    out = []
    for source, table in SILVER_TABLE_FOR_SOURCE.items():
        c = load_contract(source)
        fq = layers.fq(layers.silver, table)
        desc = c.description.replace("'", "")
        out.append(f"COMMENT ON TABLE {fq} IS '{desc}'")
        out.append(
            f"ALTER TABLE {fq} SET TAGS ('source_owner' = '{c.owner}', "
            f"'freshness_sla_hours' = '{c.freshness_sla_hours}', 'layer' = 'silver')"
        )
    for (layer, table), cols in pii_map().items():
        fq = layers.fq(layers.schema_of(layer), table)
        for col, pii in cols.items():
            out.append(f"ALTER TABLE {fq} ALTER COLUMN `{col}` SET TAGS ('pii' = '{pii}')")
    return out


# הרשאות: אנליסטים רואים רק את שכבת ההגשה, ומהנדסים את הכול.
def grant_sql(layers: Layers) -> list[str]:
    c = f"`{layers.catalog}`"
    stmts = [
        f"GRANT USE CATALOG ON CATALOG {c} TO `{ANALYSTS}`",
        f"GRANT USE SCHEMA, SELECT ON SCHEMA {c}.`{layers.serving}` TO `{ANALYSTS}`",
        f"GRANT USE CATALOG ON CATALOG {c} TO `{ENGINEERS}`",
    ]
    for schema in (layers.bronze, layers.silver, layers.gold, layers.serving):
        stmts.append(f"GRANT USE SCHEMA, SELECT ON SCHEMA {c}.`{schema}` TO `{ENGINEERS}`")
    return stmts


# כל הפקודות לפי סדר התלות: קודם פונקציות, אחר כך views ואז תגיות.
def governance_sql(
    layers: Layers, columns: dict[tuple[str, str], list[str]], include_grants: bool = False
) -> list[str]:
    """All statements, in dependency order. `columns` maps (layer, table) -> column list."""
    stmts = mask_function_sql(layers) + access_table_sql(layers)
    stmts += [
        secure_view_sql(layers, layer, table, columns[(layer, table)])
        for layer, table in published_tables()
        if (layer, table) in columns
    ]
    stmts += tag_sql(layers)
    if include_grants:  # groups must exist first; Free Edition has none by default
        stmts += grant_sql(layers)
    return stmts


def _split(schema_fqn: str) -> tuple[str, str]:
    catalog, schema = schema_fqn.split(".")
    return catalog, schema


# מפעיל את הפקודות על הטבלאות שקיימות בפועל.
def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bronze-dir", required=True, help="catalog.schema")
    parser.add_argument("--silver-dir", required=True, help="catalog.schema")
    parser.add_argument("--gold-dir", required=True, help="catalog.schema")
    parser.add_argument("--serving-dir", required=True, help="catalog.schema for views")
    parser.add_argument("--grants", action="store_true", help="also apply GRANTs to groups")
    args = parser.parse_args(argv)

    from commissions_pipeline.utils.spark_session import get_spark

    catalog, bronze = _split(args.bronze_dir)
    layers = Layers(catalog, bronze, _split(args.silver_dir)[1], _split(args.gold_dir)[1], _split(args.serving_dir)[1])
    spark = get_spark("governance")
    columns = {
        (layer, table): spark.table(f"{layers.catalog}.{layers.schema_of(layer)}.{table}").columns
        for layer, table in published_tables()
        if spark.catalog.tableExists(f"{layers.catalog}.{layers.schema_of(layer)}.{table}")
    }
    stmts = governance_sql(layers, columns, args.grants)
    for stmt in stmts:
        spark.sql(stmt)
    print(f"Applied {len(stmts)} governance statements ({len(columns)} serving views)")


if __name__ == "__main__":
    main()
