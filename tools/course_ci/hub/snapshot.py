"""Runs the real pipeline on a tiny synthetic lakehouse and records every table's schema.

    python -m tools.course_ci.hub.snapshot            # needs pyspark + delta-spark (requirements.txt)

Writes course/hub/schemas.json: for each table of Bronze, Silver and Gold, the columns with their
Spark types, and three sample rows (personal data masked, lineage columns left out). The hub
generator is pure Python and reads this file, so the site never shows a column the code does not
produce. Run it again whenever a transformation changes shape. The hub CI job runs it too and fails
when the committed file differs (the schema part only; sample values are not compared).

The data is the project's own generator with a fixed seed, so the file is reproducible.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import tempfile
from datetime import date
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
OUT = REPO / "course" / "hub" / "schemas.json"
SAMPLE_ROWS = 3
LINEAGE = {"_ingested_at", "_source_file", "_ingest_run_id", "_bronze_ingested_at"}
# values that change on every run: left out of the samples so the file stays reproducible
VOLATILE = {
    "run_timestamp",
    "run_id",
    "ingested_at",
    "checked_at",
    "last_ingested_at",
    "hours_since_ingest",
    "file_path",
}
RUN_DAYS = (date(2026, 12, 14), date(2026, 12, 15))  # Mon, Tue: both source systems deliver

# Masking mirrors governance/policies.py MASK_EXPRESSIONS: what a reader without PII rights sees.
MASKS = {
    "name": lambda v: v[:1] + "****",
    "email": lambda v: re.sub(r"^[^@]+", "****", v),
    "government_id": lambda v: "****" + v[-2:],
    "customer_id": lambda v: "sha256:" + v[:0] + "…",
    "phone": lambda v: "***-***-" + v[-4:],
}


RAW_PII = re.compile(
    r'("(?:email|phone|first_name|last_name|customer_id|license_number)"\s*:\s*")[^"]*(")'
)


def _pii_columns() -> dict[str, str]:
    """column name -> pii class, over every contract plus the derived columns of Gold."""
    sys.path.insert(0, str(REPO / "src"))
    from commissions_pipeline.contracts.contract import all_contracts
    from commissions_pipeline.governance.policies import DERIVED_PII

    out: dict[str, str] = {}
    for c in all_contracts():
        out.update(c.pii_columns)
    for cols in DERIVED_PII.values():
        out.update(cols)
    return out


def _jsonable(v):
    if v is None or isinstance(v, (bool, int, float, str)):
        return v
    return str(v)


def build_lakehouse(root: Path):
    # Spark workers must run the interpreter that runs the driver
    os.environ.setdefault("PYSPARK_PYTHON", sys.executable)
    os.environ.setdefault("PYSPARK_DRIVER_PYTHON", sys.executable)
    sys.path.insert(0, str(REPO / "src"))
    from commissions_pipeline.aggregations import run_gold
    from commissions_pipeline.ingestion import bronze_ingest, fx_rates, stream_ingest
    from commissions_pipeline.ingestion.generate_synthetic_data import (
        GeneratorConfig,
        generate,
        write_all,
    )
    from commissions_pipeline.monitoring import health
    from commissions_pipeline.orchestration import check_sources
    from commissions_pipeline.sources.simulator import simulate_day
    from commissions_pipeline.transformations import run_silver
    from commissions_pipeline.utils.spark_session import get_spark

    spark = get_spark("hub-snapshot")
    spark.sparkContext.setLogLevel("ERROR")
    landing = root / "landing"
    cfg = GeneratorConfig(
        num_agents=30,
        num_policies=400,
        years=2,
        seed=3,
        end_date=date(2026, 12, 10),
        output_dir=str(landing / "raw"),
    )
    write_all(generate(cfg), cfg.output_dir)
    bronze, silver, gold = (str(root / n) for n in ("bronze", "silver", "gold"))
    bronze_ingest.run(spark, str(landing / "raw"), bronze)
    for d in RUN_DAYS:
        simulate_day(str(landing), d, frozenset(), chaos=False)
        if d == RUN_DAYS[-1]:  # a truncated JSON line, the way a gateway outage leaves one
            gw = landing / "payment_gateway" / f"date={d.isoformat()}"
            (gw / "events_truncated.jsonl").write_text('{"event_id": "evt-trunc", "event_ty\n')
        bronze_ingest.run(spark, str(landing / "raw"), bronze)
        stream_ingest.run(spark, str(landing), bronze)
        fx_rates.run(spark, str(landing), bronze, d, use_api=False)
        check_sources.record(check_sources.check(str(landing), d), bronze)
    run_silver.run(spark, bronze, silver)
    run_gold.run(spark, silver, gold)
    health.run(spark, bronze, silver, gold)
    return spark


def snapshot(root: Path) -> dict:
    spark = build_lakehouse(root)
    pii = _pii_columns()
    tables: dict[str, dict] = {}
    for layer in ("bronze", "silver", "gold"):
        base = root / layer
        for log in sorted(base.rglob("_delta_log")):
            path = log.parent
            rel = path.relative_to(base).as_posix()
            name = rel.strip("/").replace("/", "_").lstrip("_")  # Unity Catalog naming
            df = spark.read.format("delta").load(str(path))
            cols = [
                {"name": f.name, "type": f.dataType.simpleString(), "nullable": f.nullable}
                for f in df.schema.fields
            ]
            visible = [
                c["name"] for c in cols if c["name"] not in LINEAGE and c["name"] not in VOLATILE
            ]
            rows = []
            if visible:
                order = [c for c in visible][:1]
                for r in df.select(*visible).orderBy(*order).limit(SAMPLE_ROWS).collect():
                    row = {}
                    for k in visible:
                        v = r[k]
                        if isinstance(v, str) and k in pii and pii[k] in MASKS:
                            v = MASKS[pii[k]](v)
                        if k == "_raw" and isinstance(
                            v, str
                        ):  # JSON lines carry personal fields too
                            v = RAW_PII.sub(r"\1****\2", v)
                        row[k] = _jsonable(v)
                    rows.append(row)
            tables[f"{layer}.{name}"] = {
                "layer": layer,
                "name": name,
                "columns": cols,
                "sample": rows,
            }
    spark.stop()
    return {"tables": dict(sorted(tables.items()))}


def structure(data: dict) -> dict[str, list[tuple[str, str]]]:
    """Tables with their (column, type) pairs: what a code change can break. Sample rows are left out."""
    return {k: [(c["name"], c["type"]) for c in v["columns"]] for k, v in data["tables"].items()}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", default=str(OUT))
    ap.add_argument(
        "--check",
        action="store_true",
        help="run the pipeline and fail when the committed schemas.json no longer describes it",
    )
    args = ap.parse_args(argv)
    with tempfile.TemporaryDirectory(prefix="hub-snapshot-") as tmp:
        data = snapshot(Path(tmp))
    if args.check:
        old = structure(json.loads(Path(args.out).read_text(encoding="utf8")))
        new = structure(data)
        diffs = [f"table added: {k}" for k in sorted(new.keys() - old.keys())]
        diffs += [f"table removed: {k}" for k in sorted(old.keys() - new.keys())]
        diffs += [
            f"columns or types changed: {k}"
            for k in sorted(old.keys() & new.keys())
            if old[k] != new[k]
        ]
        for d in diffs:
            print(f"snapshot: {d}", file=sys.stderr)
        if diffs:
            print(
                "snapshot: run `python -m tools.course_ci.hub.snapshot` (about 10 minutes, needs Java 17 "
                "and requirements.txt), then `python -m tools.course_ci.hub`, and commit both.",
                file=sys.stderr,
            )
        return 1 if diffs else 0
    Path(args.out).write_text(
        json.dumps(data, ensure_ascii=False, indent=1, sort_keys=False) + "\n", encoding="utf8"
    )
    print(f"{len(data['tables'])} tables -> {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
