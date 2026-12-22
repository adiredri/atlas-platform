# מה הקובץ: כתובות של טבלאות, גם כנתיב במחשב וגם כשם ב-Unity Catalog (קטלוג הנתונים של Databricks).
# למה הוא כאן: אותו קוד טרנספורמציה רץ מקומית, ב-CI ובענן. ההבדל הוא בהגדרה ולא בקוד.
# מה נכנס: בסיס של שכבה ושם טבלה.
# מה יוצא: כתובת מלאה, ופונקציית קריאה מתאימה.

"""Table addressing that works both on a laptop (Delta paths) and in Unity Catalog.

Every layer location ("base") is either:

* a filesystem path, e.g. ``data/silver`` or ``/Volumes/workspace/x/landing`` -> tables are
  Delta directories ``<base>/<name>``, read with ``spark.read.format("delta").load``;
* a Unity Catalog schema, e.g. ``workspace.commissions_silver`` -> tables are managed tables
  ``<catalog>.<schema>.<name>``, read with ``spark.table``.

So the same transformation code runs locally, in CI and on Databricks, and the
choice is made by configuration (the ``--*-dir`` arguments), not by code changes.
"""

from __future__ import annotations

import re

from pyspark.sql import DataFrame, SparkSession

# ביטויים רגולריים (regex): catalog.schema הוא סכמה, ו-catalog.schema.table הוא טבלה.
_UC_SCHEMA = re.compile(r"^[A-Za-z0-9_`-]+\.[A-Za-z0-9_`-]+$")
_UC_TABLE = re.compile(r"^[A-Za-z0-9_`-]+\.[A-Za-z0-9_`-]+\.[A-Za-z0-9_`-]+$")


# האם הבסיס הוא סכמה בקטלוג ולא תיקייה.
def is_uc_schema(base: str) -> bool:
    """True for ``catalog.schema`` (no slash, exactly one dot)."""
    return bool(_UC_SCHEMA.match(base))


# האם הכתובת היא טבלה בקטלוג.
def is_uc_table(ref: str) -> bool:
    """True for ``catalog.schema.table`` (no slash, exactly two dots)."""
    return bool(_UC_TABLE.match(ref))


# מרכיב כתובת. בקטלוג אסור לוכסן בשם, ולכן תת-תיקייה הופכת לקו תחתון.
def table_ref(base: str, name: str) -> str:
    """Address of table ``name`` inside layer ``base``.

    Locally, names may contain folders (``_quarantine/dim_policy``). Unity Catalog
    names can't, so they are flattened: ``_quarantine/dim_policy`` ->
    ``quarantine_dim_policy`` and ``_dq_log`` -> ``dq_log``.
    """
    if is_uc_schema(base):
        flat = name.strip("/").replace("/", "_").lstrip("_")
        return f"{base}.{flat}"
    return f"{base.rstrip('/')}/{name}"


# קריאה של טבלה, לפי סוג הכתובת.
def read_delta(spark: SparkSession, ref: str) -> DataFrame:
    if is_uc_table(ref):
        return spark.table(ref)
    return spark.read.format("delta").load(ref)
