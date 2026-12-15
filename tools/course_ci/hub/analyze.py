"""Static analysis of src/commissions_pipeline: which code writes and reads which table.

Pure `ast`, no Spark. For every module it finds the `table_ref(<layer dir>, "<name>")` calls and
decides, from where each one sits, whether the module writes or reads that table; it also lifts
the data-quality `Check(...)` objects of every `run_checks(...)` call and the contracts a module
loads. The result is the skeleton of the table catalog and of the lineage graph. Column lists and
types are NOT guessed here: they come from the Spark snapshot (see snapshot.py), and a test fails
when this analysis and the snapshot disagree about which tables exist.

Calls whose table name is computed at run time (`table_ref(out_dir, name)` inside a loop) are
resolved through a small, explicit list in DYNAMIC below, each entry naming the code it stands for.
"""

from __future__ import annotations

import ast
from dataclasses import dataclass, field
from pathlib import Path

PKG = "src/commissions_pipeline"
WRITE_CALLS = {"write_delta", "merge_into_silver", "upsert_delta"}
# a table_ref whose first argument is one of these names points into that layer
DIR_LAYER = {
    "bronze_dir": "bronze",
    "silver_dir": "silver",
    "gold_dir": "gold",
}
# modules whose `out_dir` / `ref` arguments are the Bronze location
BRONZE_WRITERS = (
    "ingestion/bronze_ingest.py",
    "ingestion/stream_ingest.py",
    "ingestion/fx_rates.py",
)
# logs written by shared helpers rather than by one transformation
INFRA = {
    ("silver", "dq_log"): ("src/commissions_pipeline/dq/expectations.py", "log_results"),
    ("bronze", "ingest_log"): (
        "src/commissions_pipeline/ingestion/bronze_ingest.py",
        "_record_ingested",
    ),
}
DRIFT_CHECKS = [
    {
        "name": "schema_required_columns_present",
        "description": "a required column of the data contract is missing from the delivery",
        "severity": "error",
    },
    {
        "name": "schema_no_unexpected_columns",
        "description": "the delivery has a column that is not in the data contract",
        "severity": "warn",
    },
]


@dataclass(frozen=True)
class Ref:
    path: str
    symbol: str


@dataclass
class TableInfo:
    layer: str
    name: str
    writer: Ref | None = None
    reads: set[tuple[str, str]] = field(default_factory=set)
    checks: list[dict] = field(default_factory=list)
    contracts: list[str] = field(default_factory=list)
    mode: str | None = None
    partition_by: list[str] = field(default_factory=list)

    @property
    def key(self) -> str:
        return f"{self.layer}.{self.name}"


def uc_name(name: str) -> str:
    """Unity Catalog cannot nest tables: `_quarantine/x` becomes `quarantine_x`, `_dq_log` -> `dq_log`."""
    return name.strip("/").replace("/", "_").lstrip("_")


# ---------------------------------------------------------------------------- module constants


def _consts(tree: ast.Module) -> dict[str, object]:
    out: dict[str, object] = {}
    for st in tree.body:
        if isinstance(st, (ast.Assign, ast.AnnAssign)):
            targets = st.targets if isinstance(st, ast.Assign) else [st.target]
            if st.value is None:
                continue
            try:
                val = ast.literal_eval(st.value)
            except (ValueError, SyntaxError):
                continue
            for t in targets:
                if isinstance(t, ast.Name):
                    out[t.id] = val
    return out


def _str(node: ast.AST | None, consts: dict[str, object]) -> str | None:
    """Evaluates the string expressions the pipeline uses for names: literals, constants, f-strings."""
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    if isinstance(node, ast.Name) and isinstance(consts.get(node.id), str):
        return consts[node.id]  # type: ignore[return-value]
    if isinstance(node, ast.JoinedStr):
        parts = []
        for v in node.values:
            if isinstance(v, ast.Constant):
                parts.append(str(v.value))
            elif isinstance(v, ast.FormattedValue):
                inner = v.value
                val: object = None
                if isinstance(inner, ast.Name):
                    val = consts.get(inner.id)
                elif isinstance(inner, ast.Constant):
                    val = inner.value
                if val is None:
                    return None
                spec = ""
                if isinstance(v.format_spec, ast.JoinedStr):
                    spec = "".join(
                        str(x.value) for x in v.format_spec.values if isinstance(x, ast.Constant)
                    )
                parts.append(format(val, spec))
        return "".join(parts)
    return None


def _num(node: ast.AST | None, consts: dict[str, object]) -> float | None:
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return float(node.value)
    if isinstance(node, ast.Name) and isinstance(consts.get(node.id), (int, float)):
        return float(consts[node.id])  # type: ignore[arg-type]
    return None


# ------------------------------------------------------------------------------- one module


class _Scope:
    """A function body: its table_ref calls and the variables bound to them."""

    def __init__(self, fn: ast.FunctionDef | ast.AsyncFunctionDef, symbol: str):
        self.fn = fn
        self.symbol = symbol
        self.assigned: dict[str, ast.Call] = {}
        self.lists: dict[str, list[tuple[int, ast.AST]]] = {}
        for n in ast.walk(fn):
            if (
                isinstance(n, ast.Assign)
                and len(n.targets) == 1
                and isinstance(n.targets[0], ast.Name)
            ):
                name = n.targets[0].id
                if isinstance(n.value, ast.Call) and _call_name(n.value) == "table_ref":
                    self.assigned[name] = n.value
                if isinstance(n.value, ast.List):
                    self.lists.setdefault(name, []).append((n.lineno, n.value))


def _call_name(call: ast.Call) -> str | None:
    f = call.func
    if isinstance(f, ast.Name):
        return f.id
    if isinstance(f, ast.Attribute):
        return f.attr
    return None


def _functions(tree: ast.Module):
    for st in tree.body:
        if isinstance(st, (ast.FunctionDef, ast.AsyncFunctionDef)):
            yield st, st.name


def _layer_of(arg: ast.AST, relpath: str) -> str | None:
    if isinstance(arg, ast.Name):
        if arg.id in DIR_LAYER:
            return DIR_LAYER[arg.id]
        if arg.id in ("out_dir", "target") and relpath.endswith(BRONZE_WRITERS):
            return "bronze"
        if arg.id == "audit_dir" and relpath.endswith("orchestration/check_sources.py"):
            return "bronze"
    return None


def _check_from_call(call: ast.Call, consts: dict[str, object]) -> dict | None:
    if _call_name(call) != "Check" or len(call.args) < 2:
        return None
    name, desc = _str(call.args[0], consts), _str(call.args[1], consts)
    if name is None:
        return None
    kw = {k.arg: k.value for k in call.keywords if k.arg}
    sev = _str(kw.get("severity"), consts) or "error"
    out = {"name": name, "description": desc or "", "severity": sev}
    ratio = _num(kw.get("max_failure_ratio"), consts)
    if ratio:
        out["max_failure_ratio"] = ratio
    rows = _num(kw.get("max_failing_rows"), consts)
    if rows:
        out["max_failing_rows"] = int(rows)
    return out


def _checks_in(
    node: ast.AST, scope: _Scope, call_line: int, consts: dict[str, object]
) -> list[dict]:
    if isinstance(node, ast.Name):
        cands = [(ln, v) for ln, v in scope.lists.get(node.id, []) if ln < call_line]
        if not cands:
            return []
        node = max(cands, key=lambda x: x[0])[1]
    if isinstance(node, ast.List):
        return [
            c for e in node.elts if isinstance(e, ast.Call) and (c := _check_from_call(e, consts))
        ]
    return []


def analyze_module(repo: Path, relpath: str) -> list[TableInfo]:
    """Tables one module writes, with what it reads, its checks and contracts."""
    src = (repo / relpath).read_text(encoding="utf8")
    tree = ast.parse(src)
    consts = _consts(tree)
    contracts: list[str] = []
    uses_drift = False
    tables: dict[tuple[str, str], TableInfo] = {}
    reads: set[tuple[str, str]] = set()
    checks_by_table: dict[str, list[dict]] = {}

    for fn, symbol in _functions(tree):
        scope = _Scope(fn, symbol)
        write_refs: set[int] = set()  # id() of table_ref calls that are writes
        for n in ast.walk(fn):
            if not isinstance(n, ast.Call):
                continue
            cname = _call_name(n)
            if cname == "load_contract":
                c = _str(n.args[0], consts) if n.args else None
                if c and c not in contracts:
                    contracts.append(c)
            if cname in ("conform_and_dedup", "check_schema_drift"):
                uses_drift = True
            if cname in WRITE_CALLS:
                mode = None
                parts: list[str] = []
                for k in n.keywords:
                    if k.arg == "mode":
                        mode = _str(k.value, consts)
                    if k.arg == "partition_by" and isinstance(k.value, ast.List):
                        parts = [str(e.value) for e in k.value.elts if isinstance(e, ast.Constant)]
                if cname == "upsert_delta" or cname == "merge_into_silver":
                    mode = "merge"
                for a in n.args:
                    ref = a
                    if isinstance(a, ast.Name) and a.id in scope.assigned:
                        ref = scope.assigned[a.id]
                    if (
                        isinstance(ref, ast.Call)
                        and _call_name(ref) == "table_ref"
                        and len(ref.args) == 2
                    ):
                        layer = _layer_of(ref.args[0], relpath)
                        name = _str(ref.args[1], consts)
                        if layer and name:
                            write_refs.add(id(ref))
                            t = tables.setdefault(
                                (layer, uc_name(name)), TableInfo(layer, uc_name(name))
                            )
                            t.writer = Ref(relpath, symbol)
                            t.mode = mode
                            t.partition_by = parts or t.partition_by
            if cname == "run_checks":
                tn = None
                for k in n.keywords:
                    if k.arg == "table_name":
                        tn = _str(k.value, consts)
                found = None
                for k in n.keywords:
                    if k.arg == "checks":
                        found = k.value
                if found is None and len(n.args) >= 3:
                    found = n.args[2]
                if tn and found is not None:
                    checks_by_table.setdefault(tn, []).extend(
                        _checks_in(found, scope, n.lineno, consts)
                    )
        for n in ast.walk(fn):
            if isinstance(n, ast.Call) and _call_name(n) == "table_ref" and len(n.args) == 2:
                if id(n) in write_refs:
                    continue
                layer = _layer_of(n.args[0], relpath)
                name = _str(n.args[1], consts)
                if layer and name and not name.startswith(("_dq_log", "_ingest_log")):
                    reads.add((layer, uc_name(name)))
                elif layer and name is None and not relpath.endswith(BRONZE_WRITERS):
                    reads.add((layer, "*"))  # computed name: expanded by the caller
            if isinstance(n, ast.Call) and _call_name(n) == "read_new_bronze" and len(n.args) >= 3:
                name = _str(n.args[2], consts)
                if name:
                    reads.add(("bronze", name))

    for t in tables.values():
        t.reads = {r for r in reads if r not in {(x.layer, x.name) for x in tables.values()}}
        t.contracts = contracts
        t.checks = list(checks_by_table.get(t.name, []))
        if uses_drift and t.layer == "silver" and not t.name.startswith("quarantine_"):
            t.checks += [dict(d) for d in DRIFT_CHECKS]
    return sorted(tables.values(), key=lambda t: t.key)


# --------------------------------------------------------------------------- the whole repo

# (layer, table) -> tables its writer really reads, where one module writes several tables that
# read different inputs and the single-module rule above would over-connect them.
SPLIT_READS = {
    ("silver", "dim_product"): {("bronze", "products")},
    ("silver", "dim_commission_plan"): {("bronze", "commission_plans")},
    ("silver", "quarantine_payment_events"): {("bronze", "payment_events")},
}
# silver table -> data contracts that feed it, where the module's load_contract calls cover several
CONTRACTS = {
    "dim_product": ["products"],
    "dim_commission_plan": ["commission_plans"],
    "dim_agent_crm": ["crm_agent_cdc"],
    "quarantine_dim_policy": ["policies"],
    "fx_rates_daily": ["fx_rates"],
}
# Bronze tables written in loops over a list or dict constant, resolved from that constant.
DYNAMIC = [
    ("ingestion/bronze_ingest.py", "run", ("REFERENCE_TABLES", "INCREMENTAL_TABLES"), "list"),
    ("ingestion/stream_ingest.py", "run", ("STREAM_SOURCES",), "dict_values"),
]


def _literal_values(tree: ast.Module, name: str, kind: str) -> list[str]:
    """String values of a module-level list, or of a dict whose keys may be attributes."""
    for st in tree.body:
        if isinstance(st, ast.Assign) and any(
            isinstance(t, ast.Name) and t.id == name for t in st.targets
        ):
            v = st.value
            elts = (
                v.values
                if isinstance(v, ast.Dict) and kind == "dict_values"
                else getattr(v, "elts", [])
            )
            return [
                e.value for e in elts if isinstance(e, ast.Constant) and isinstance(e.value, str)
            ]
    raise KeyError(f"{name} not found")


def _dynamic_bronze(repo: Path) -> list[TableInfo]:
    out = []
    for rel, symbol, names, kind in DYNAMIC:
        path = f"{PKG}/{rel}"
        tree = ast.parse((repo / path).read_text(encoding="utf8"))
        for n in names:
            for name in _literal_values(tree, n, kind):
                out.append(TableInfo("bronze", name, writer=Ref(path, symbol), mode="append"))
    return out


def analyze_repo(repo: Path) -> dict[str, TableInfo]:
    pkg = repo / PKG
    tables: dict[str, TableInfo] = {}
    for sub in ("transformations", "aggregations", "ingestion", "monitoring", "orchestration"):
        for f in sorted((pkg / sub).glob("*.py")):
            if f.name.startswith("run_") or f.name in ("__init__.py", "generate_synthetic_data.py"):
                continue
            for t in analyze_module(repo, f"{PKG}/{sub}/{f.name}"):
                if t.key in tables:
                    tables[t.key].reads |= t.reads
                    tables[t.key].checks += t.checks
                else:
                    tables[t.key] = t
    for t in _dynamic_bronze(repo):
        if t.key not in tables:
            tables[t.key] = t
    for (layer, name), (path, symbol) in INFRA.items():
        tables.setdefault(
            f"{layer}.{name}", TableInfo(layer, name, writer=Ref(path, symbol), mode="append")
        )
    for t in tables.values():
        if t.layer == "bronze" and t.name in ("payment_events", "crm_agent_cdc"):
            t.contracts = [t.name]  # the Bronze table of a stream carries its contract's name
    for t in tables.values():
        expanded: set[tuple[str, str]] = set()
        for layer, name in t.reads:
            if name == "*":
                expanded |= {
                    (layer, x.name)
                    for x in tables.values()
                    if x.layer == layer and x.name not in ("ingest_log", "source_deliveries")
                }
            else:
                expanded.add((layer, name))
        t.reads = expanded
        if t.layer == "silver" and t.name in CONTRACTS:
            t.contracts = CONTRACTS[t.name]
        if (t.layer, t.name) in SPLIT_READS:
            t.reads = set(SPLIT_READS[(t.layer, t.name)])
    # every Silver table logs its checks to dq_log; that is shown on the table pages, not as lineage
    # (it would draw an edge from every Silver table), but the health mart really does read the log
    if "gold.pipeline_health" in tables:
        tables["gold.pipeline_health"].reads.add(("silver", "dq_log"))
    return dict(sorted(tables.items()))
