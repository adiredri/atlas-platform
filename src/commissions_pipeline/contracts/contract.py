"""Data contracts: the agreed shape of each source feed, written down as YAML.

A contract says which columns a source must send, their types, the primary key, which
columns hold PII, who owns the feed and how fresh it must be. The pipeline uses it to:

* conform Bronze strings to typed Silver columns (``conform``),
* detect schema drift: missing required columns (error) and unexpected new columns (warn),
* drive governance: PII columns get masks in Unity Catalog (see ``governance/``),
* fail CI when the code and the contract disagree (``tests/unit/test_contracts.py``).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from functools import cache
from importlib import resources

import yaml
from pyspark.sql import DataFrame
from pyspark.sql import functions as F

SPARK_TYPES = {"string", "date", "double", "int", "long", "boolean", "timestamp"}


@dataclass(frozen=True)
class Column:
    name: str
    type: str
    required: bool = True
    pii: str | None = None


@dataclass(frozen=True)
class Contract:
    name: str
    owner: str
    primary_key: tuple[str, ...]
    load_type: str
    freshness_sla_hours: int
    columns: tuple[Column, ...]
    description: str = ""
    extra: dict = field(default_factory=dict, compare=False, hash=False)

    @property
    def column_names(self) -> list[str]:
        return [c.name for c in self.columns]

    @property
    def required_columns(self) -> list[str]:
        return [c.name for c in self.columns if c.required]

    @property
    def pii_columns(self) -> dict[str, str]:
        return {c.name: c.pii for c in self.columns if c.pii}


@dataclass(frozen=True)
class DriftReport:
    missing_columns: tuple[str, ...]
    missing_required: tuple[str, ...]
    unexpected_columns: tuple[str, ...]

    @property
    def is_breaking(self) -> bool:
        return bool(self.missing_required)


def _parse(raw: dict) -> Contract:
    cols = tuple(Column(**c) for c in raw["columns"])
    for c in cols:
        if c.type not in SPARK_TYPES:
            raise ValueError(f"{raw['name']}.{c.name}: unsupported type {c.type!r}")
    pk = tuple(raw["primary_key"])
    unknown_pk = set(pk) - {c.name for c in cols}
    if unknown_pk:
        raise ValueError(f"{raw['name']}: primary key columns not declared: {unknown_pk}")
    return Contract(
        name=raw["name"],
        owner=raw["owner"],
        primary_key=pk,
        load_type=raw["load_type"],
        freshness_sla_hours=int(raw["freshness_sla_hours"]),
        columns=cols,
        description=raw.get("description", ""),
    )


@cache
def load_contract(name: str) -> Contract:
    text = resources.files("commissions_pipeline.contracts").joinpath(f"{name}.yaml").read_text()
    return _parse(yaml.safe_load(text))


def all_contracts() -> list[Contract]:
    files = resources.files("commissions_pipeline.contracts").iterdir()
    return [load_contract(f.name[:-5]) for f in sorted(files, key=str) if f.name.endswith(".yaml")]


LINEAGE_COLUMNS = ("_ingested_at", "_source_file", "_ingest_run_id")


def drift_report(df: DataFrame, contract: Contract) -> DriftReport:
    present = set(df.columns) - set(LINEAGE_COLUMNS)
    expected = set(contract.column_names)
    missing = tuple(sorted(expected - present))
    return DriftReport(
        missing_columns=missing,
        missing_required=tuple(c for c in missing if c in contract.required_columns),
        unexpected_columns=tuple(sorted(present - expected)),
    )


def conform(df: DataFrame, contract: Contract, keep: tuple[str, ...] = ()) -> DataFrame:
    """Cast Bronze (all-string) columns to contract types and select contract columns.

    Missing optional columns are added as typed NULLs. Unexpected columns are dropped here
    (they stay in Bronze, so nothing is lost, and ``drift_report`` reports them).
    Values that don't parse become NULL, which the not-null checks then catch.
    """
    out = []
    for c in contract.columns:
        if c.name in df.columns:
            out.append(F.col(c.name).cast(c.type).alias(c.name))
        else:
            out.append(F.lit(None).cast(c.type).alias(c.name))
    return df.select(*out, *[F.col(k) for k in keep if k in df.columns])
