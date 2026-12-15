"""Assembles the project hub data from the repo.

Inputs, all in the repo:
  src/commissions_pipeline/**           analysed with ast (analyze.py)
  src/commissions_pipeline/contracts    the data contracts: owner, keys, freshness, PII
  resources/*.yml, pyproject.toml       jobs, tasks, schedules, entry points (jobs.py)
  docs/adr/                             the ADR index (adrs.py)
  course/hub/schemas.json               column names and types, from running the pipeline (snapshot.py)
  course/hub/notes/*.yaml               the Hebrew text a person wrote: summaries, story, guides

Outputs:
  course/hub/tables/<id>.yaml           one card per table, the shape of course/schema/table.schema.json
  site/src/features/hub/data/hub.json   everything the hub pages show (cards, jobs, ADRs, history, ...)

`python -m tools.course_ci.hub` writes both. `--check` fails when either differs from what the
repo produces now, which is what keeps the catalog from drifting away from the code.
"""

from __future__ import annotations

import ast
import json
import re
from pathlib import Path

import yaml

from . import adrs as adrs_mod
from . import jobs as jobs_mod
from .analyze import TableInfo, analyze_repo

REPO = Path(__file__).resolve().parents[3]
HUB = "course/hub"
OUT_JSON = "site/src/features/hub/data/hub.json"
GITHUB = "https://github.com/adiredri/insurance-agent-commissions"
LINEAGE_COLUMNS = ("_ingested_at", "_source_file", "_ingest_run_id", "_bronze_ingested_at")
LAYER_ORDER = {"landing": 0, "bronze": 1, "silver": 2, "gold": 3, "serving": 4}


class HubError(Exception):
    pass


def kebab(name: str) -> str:
    return name.replace("_", "-")


def table_id(layer: str, name: str) -> str:
    return f"serving-{kebab(name)}" if layer == "serving" else kebab(name)


def _read_yaml(repo: Path, rel: str) -> dict:
    p = repo / rel
    return yaml.safe_load(p.read_text(encoding="utf8")) or {} if p.exists() else {}


def _py_line(repo: Path, path: str, symbol: str) -> int | None:
    if not path.endswith(".py") or symbol == "@file":
        return 1 if (repo / path).exists() else None
    tree = ast.parse((repo / path).read_text(encoding="utf8"))
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.ClassDef)) and node.name == symbol:
            return node.lineno
    return None


def ref(repo: Path, path: str, symbol: str) -> dict:
    line = _py_line(repo, path, symbol)
    return {"path": path, "symbol": symbol, **({"line": line} if line else {})}


# ---------------------------------------------------------------- governance and contracts


def _literal(repo: Path, path: str, name: str):
    tree = ast.parse((repo / path).read_text(encoding="utf8"))
    for st in tree.body:
        if isinstance(st, ast.Assign) and any(
            isinstance(t, ast.Name) and t.id == name for t in st.targets
        ):
            return ast.literal_eval(st.value)
    raise HubError(f"{name} not found in {path}")


def contracts(repo: Path) -> dict[str, dict]:
    out = {}
    for f in sorted((repo / "src/commissions_pipeline/contracts").glob("*.yaml")):
        c = yaml.safe_load(f.read_text(encoding="utf8"))
        out[c["name"]] = {
            "name": c["name"],
            "owner": c["owner"],
            "description": c.get("description", ""),
            "primary_key": c["primary_key"],
            "load_type": c["load_type"],
            "freshness_sla_hours": c["freshness_sla_hours"],
            "path": f"src/commissions_pipeline/contracts/{f.name}",
            "columns": {
                col["name"]: {
                    "required": col.get("required", True),
                    **({"pii": col["pii"]} if col.get("pii") else {}),
                }
                for col in c["columns"]
            },
        }
    return out


def landing_sources(repo: Path) -> list[dict]:
    """The four Source(...) objects of sources/layout.py."""
    path = "src/commissions_pipeline/sources/layout.py"
    tree = ast.parse((repo / path).read_text(encoding="utf8"))
    out = []
    for n in ast.walk(tree):
        if (
            isinstance(n, ast.Call)
            and isinstance(n.func, ast.Name)
            and n.func.id == "Source"
            and len(n.args) == 4
            and all(isinstance(a, ast.Constant) for a in n.args)
        ):
            name, system, critical, folder = (a.value for a in n.args)  # type: ignore[attr-defined]
            out.append({"id": name, "system": system, "critical": critical, "folder": folder})
    if len(out) != 4:
        raise HubError(f"expected 4 sources in layout.py, found {len(out)}")
    return out


# --------------------------------------------------------------------------------- the model


def build_model(repo: Path = REPO) -> dict:
    notes_t = _read_yaml(repo, f"{HUB}/notes/tables.yaml")
    notes_cols = _read_yaml(repo, f"{HUB}/notes/columns.yaml")
    snap = json.loads((repo / HUB / "schemas.json").read_text(encoding="utf8"))["tables"]
    analysis = analyze_repo(repo)
    cons = contracts(repo)
    sources = landing_sources(repo)
    jobs = jobs_mod.read_jobs(repo, analysis)

    silver_for_source = _literal(
        repo, "src/commissions_pipeline/governance/policies.py", "SILVER_TABLE_FOR_SOURCE"
    )
    gold_published = _literal(
        repo, "src/commissions_pipeline/governance/policies.py", "GOLD_TABLES"
    )
    derived_pii = _literal(repo, "src/commissions_pipeline/governance/policies.py", "DERIVED_PII")
    row_filtered = _literal(
        repo, "src/commissions_pipeline/governance/policies.py", "ROW_FILTERED_GOLD"
    )
    published = [("silver", t) for t in silver_for_source.values()] + [
        ("gold", t) for t in gold_published
    ]

    problems: list[str] = []
    missing_in_snapshot = sorted(set(analysis) - set(snap))
    extra_in_snapshot = sorted(set(snap) - set(analysis))
    if missing_in_snapshot or extra_in_snapshot:
        problems.append(
            "the code analysis and the Spark snapshot disagree about the tables: "
            f"only in the analysis {missing_in_snapshot}, only in the snapshot {extra_in_snapshot}. "
            "Run `python -m tools.course_ci.hub.snapshot` after a pipeline change."
        )

    built_by: dict[str, list[dict]] = {}
    for j in jobs:
        for t in j["tasks"]:
            for key in t.get("builds", []):
                built_by.setdefault(key, []).append({"job": j["id"], "task": t["key"]})

    # contract owner -> where the bytes come from
    cards: dict[str, dict] = {}
    for key, info in analysis.items():
        if key not in snap:
            continue
        cards[key] = _card(
            repo, info, snap[key], cons, notes_t, notes_cols, derived_pii, built_by, problems
        )

    # lineage in both directions, by "layer.name"
    for key, c in cards.items():
        c["lineage"]["upstream"] = sorted(
            f"{a}.{b}" for a, b in analysis[key].reads if f"{a}.{b}" in cards
        )
    for key, c in cards.items():
        c["lineage"]["downstream"] = sorted(
            k for k, o in cards.items() if key in o["lineage"]["upstream"]
        )
        c["readers"] = [
            ref(repo, analysis[k].writer.path, "@file")
            for k in c["lineage"]["downstream"]
            if analysis[k].writer
        ]
        c["readers"] = _uniq(c["readers"])

    serving = []
    for layer, name in published:
        base = cards.get(f"{layer}.{name}")
        if not base:
            problems.append(f"governance publishes {layer}.{name}, which is not a table")
            continue
        masked = [c["name"] for c in base["columns"] if c.get("pii")]
        sid = table_id("serving", name)
        base["lineage"]["downstream"] = sorted([*base["lineage"]["downstream"], f"serving.{name}"])
        serving.append(
            {
                "id": sid,
                "name": name,
                "layer": "serving",
                "of": base["id"],
                "summary": f"תצוגה (view) מוגנת של הטבלה {name} לאנליסטים: עמודות מידע אישי מוסתרות"
                + (" ושורות מסוננות לפי הסוכנות של המשתמש." if name in row_filtered else "."),
                "grain": base["grain"],
                "writer": ref(repo, "src/commissions_pipeline/governance/policies.py", "main"),
                "masked_columns": masked,
                "row_filtered": name in row_filtered,
                "lineage": {"upstream": [base["key"]], "downstream": []},
                "key": f"serving.{name}",
            }
        )

    sources_out = _sources(sources, cons, cards, notes_t, problems)
    return {
        "tables": [*sorted(cards.values(), key=_sort_key), *sorted(serving, key=_sort_key)],
        "sources": sources_out,
        "contracts": list(cons.values()),
        "jobs": jobs,
        "adrs": adrs_mod.read_adrs(repo),
        "problems": problems,
        "published": [f"{a}.{b}" for a, b in published],
    }


def _uniq(items: list[dict]) -> list[dict]:
    seen, out = set(), []
    for i in items:
        k = (i["path"], i["symbol"])
        if k not in seen:
            seen.add(k)
            out.append(i)
    return out


def _sort_key(c: dict):
    return (LAYER_ORDER[c["layer"]], c["name"])


def _card(
    repo, info: TableInfo, snap, cons, notes_t, notes_cols, derived_pii, built_by, problems
) -> dict:
    key = info.key
    n = notes_t.get(key) or {}
    if not n:
        problems.append(f"no Hebrew note for {key} in {HUB}/notes/tables.yaml")
    owner = [cons[c] for c in info.contracts if c in cons]
    if info.layer == "bronze" and info.name in cons and not owner:
        owner = [cons[info.name]]  # a Bronze table carries the name of its source's contract
    pii = {}
    for c in owner:
        pii |= {k: v["pii"] for k, v in c["columns"].items() if v.get("pii")}
    pii |= derived_pii.get(info.name, {}) if info.layer == "gold" else {}
    cols = []
    names = [c["name"] for c in snap["columns"]]
    for col in snap["columns"]:
        name = col["name"]
        desc = (n.get("columns") or {}).get(name) or notes_cols.get(name)
        entry = {"name": name, "type": col["type"], "nullable": col["nullable"]}
        if name in LINEAGE_COLUMNS:
            entry["lineage"] = True
        if name in pii:
            entry["pii"] = True
            entry["pii_class"] = pii[name]
        if desc:
            entry["description"] = desc
        cols.append(entry)
    primary = n.get("primary")
    if primary is None and len(owner) == 1 and info.layer in ("bronze", "silver"):
        primary = owner[0]["primary_key"]
    if not primary:
        problems.append(f"no primary key for {key}: add `primary:` to its note")
        primary = [names[0]]
    for p in primary:
        if p not in names:
            problems.append(f"{key}: primary key column {p!r} is not a column of the table")
    for fk in n.get("foreign") or []:
        for c in fk["columns"]:
            if c not in names:
                problems.append(f"{key}: foreign key column {c!r} is not a column of the table")
    card = {
        "id": table_id(info.layer, info.name),
        "key": key,
        "name": info.name,
        "layer": info.layer,
        "summary": n.get("summary", ""),
        "grain": n.get("grain", ""),
        "columns": cols,
        "keys": {"primary": primary, **({"foreign": n["foreign"]} if n.get("foreign") else {})},
        "writer": ref(repo, info.writer.path, info.writer.symbol) if info.writer else None,
        "readers": [],
        "dq_rules": info.checks,
        "lineage": {"upstream": [], "downstream": []},
        "lessons": [],
        "contracts": [c["name"] for c in owner],
        "mode": info.mode,
        "partition_by": info.partition_by,
        "built_by": built_by.get(key, []),
        "source": n.get("source"),
        "sample": snap.get("sample", []),
    }
    if n.get("note"):
        card["note"] = n["note"]
    return card


def _sources(sources, cons, cards, notes_t, problems) -> list[dict]:
    out = []
    for s in sources:
        feeds = sorted(
            c["key"]
            for c in cards.values()
            if c["layer"] == "bronze" and c.get("source") == s["id"]
        )
        if not feeds:
            problems.append(
                f"no Bronze table is fed by source {s['id']}: set `source:` in the notes"
            )
        out.append({**s, "feeds": feeds})
    for c in cards.values():
        if (
            c["layer"] == "bronze"
            and c.get("source") not in {s["id"] for s in sources}
            and c["name"] not in ("ingest_log", "source_deliveries")
        ):
            problems.append(f"{c['key']} has no valid `source:` in its note")
    return out


# --------------------------------------------------------------------------- hand-written parts


def attach_notes(repo: Path, model: dict) -> dict:
    """Merges course/hub/notes/*.yaml (Hebrew text) with the generated model and checks every reference."""
    problems: list[str] = model["problems"]
    warnings: list[str] = model.setdefault("warnings", [])
    tables = {t["key"]: t for t in model["tables"]}
    by_id = {t["id"]: t for t in model["tables"]}
    jobs = {j["id"]: j for j in model["jobs"]}
    adr_ids = {a["id"] for a in model["adrs"]}

    jn = _read_yaml(repo, f"{HUB}/notes/jobs.yaml")
    for j in model["jobs"]:
        note = (jn.get("jobs") or {}).get(j["id"])
        if not note:
            problems.append(f"no Hebrew note for job {j['id']} in notes/jobs.yaml")
            continue
        j["summary"] = note["summary"]
        j["why"] = note.get("why", "")
        for t in j["tasks"]:
            tn = (note.get("tasks") or {}).get(t["key"])
            if tn is None:
                problems.append(f"no Hebrew note for task {j['id']}.{t['key']}")
            else:
                t["summary"] = tn
        stale = set(note.get("tasks") or {}) - {t["key"] for t in j["tasks"]}
        if stale:
            problems.append(
                f"notes/jobs.yaml describes tasks that do not exist in {j['id']}: {sorted(stale)}"
            )
    for j in set(jn.get("jobs") or {}) - set(jobs):
        problems.append(f"notes/jobs.yaml describes a job that does not exist: {j}")

    an = _read_yaml(repo, f"{HUB}/notes/adrs.yaml")
    ids = [a["id"] for a in model["adrs"]]
    for a in model["adrs"]:
        # two ADRs can share a number when threads work in parallel: such notes are keyed "<id>-<slug>"
        a["key"] = a["id"] if ids.count(a["id"]) == 1 else f"{a['id']}-{a['slug']}"
        note = (an.get("adrs") or {}).get(a["key"]) or (an.get("adrs") or {}).get(a["id"])
        if note:
            a.update(
                {"title": note["title"], "summary": note["summary"], "tags": note.get("tags", [])}
            )
            a["scope"] = note.get("scope", "project")
            for t in note.get("tables", []):
                if t not in tables:
                    problems.append(f"ADR {a['id']} note names a table that does not exist: {t}")
            a["tables"] = note.get("tables", [])
        else:
            # an ADR written in another PR must not break this one: it waits for its Hebrew note
            warnings.append(
                f"ADR {a['key']} has no Hebrew note in notes/adrs.yaml yet, so the hub leaves it out"
            )
    model["adrs"] = [a for a in model["adrs"] if "summary" in a]
    hn = _read_yaml(repo, f"{HUB}/notes/history.yaml")
    history = hn.get("history", [])
    for h in history:
        for a in h.get("adrs", []):
            if a not in adr_ids:
                problems.append(f"history PR {h['pr']} names ADR {a}, which does not exist")
        for t in h.get("tables", []):
            if t not in tables:
                problems.append(f"history PR {h['pr']} names a table that does not exist: {t}")
    model["history"] = history
    model["phases"] = hn.get("phases", [])

    dn = _read_yaml(repo, f"{HUB}/notes/day.yaml")
    day = dn.get("day", [])
    for step in day:
        j = jobs.get(step.get("job", ""))
        if step.get("job") and not j:
            problems.append(
                f"day step {step['time']} names job {step['job']}, which does not exist"
            )
        elif j and step.get("task") and step["task"] not in {t["key"] for t in j["tasks"]}:
            problems.append(
                f"day step {step['time']} names task {step['task']}, which is not in {step['job']}"
            )
    model["day"] = day
    model["failures"] = dn.get("failures", [])

    sn = _read_yaml(repo, f"{HUB}/notes/story.yaml")
    story = sn.get("story", {})
    for st in story.get("steps", []):
        for t in st.get("tables", []):
            if t not in tables:
                problems.append(f"story step {st['id']} names a table that does not exist: {t}")
        for a in st.get("adrs", []):
            if a not in adr_ids:
                problems.append(f"story step {st['id']} names ADR {a}, which does not exist")
    model["story"] = story
    guides = sn.get("guides", [])
    for g in guides:
        for s in g["steps"]:
            to = s["to"]
            m = re.match(r"^/hub/table/(.+)$", to)
            if m and m.group(1) not in by_id:
                problems.append(f"guide {g['id']} links to a table that does not exist: {to}")
    model["guides"] = guides

    arch = _read_yaml(repo, f"{HUB}/notes/architecture.yaml")
    for node in arch.get("nodes", []):
        for link in node.get("code", []):
            if not (repo / link["path"]).exists():
                problems.append(
                    f"architecture node {node['id']} points at a file that does not exist: {link['path']}"
                )
        for t in node.get("tables", []):
            if t not in tables:
                problems.append(
                    f"architecture node {node['id']} names a table that does not exist: {t}"
                )
    model["architecture"] = arch
    return model


# ---------------------------------------------------------------------------------- outputs


def card_yaml(t: dict) -> dict:
    """The shape of course/schema/table.schema.json (no underscore-leading columns, ids as strings)."""
    # the schema names columns [a-z][a-z0-9_]*, so the raw-text column "_raw" is written "raw"
    plain = lambda n: n[1:] if n == "_raw" else n  # noqa: E731
    cols = []
    for c in t["columns"]:
        if c.get("lineage") or (c["name"].startswith("_") and c["name"] != "_raw"):
            continue
        e = {"name": plain(c["name"]), "type": c["type"], "nullable": c["nullable"]}
        if c.get("description"):
            e["description"] = c["description"]
        if c.get("pii"):
            e["pii"] = True
        cols.append(e)
    out = {
        "id": t["id"],
        "name": t["name"],
        "layer": t["layer"],
        "summary": t["summary"],
        "grain": t["grain"],
        "columns": cols,
        "keys": {
            "primary": [plain(k) for k in t["keys"]["primary"]],
            **({"foreign": t["keys"]["foreign"]} if t["keys"].get("foreign") else {}),
        },
        "writer": {"path": t["writer"]["path"], "symbol": t["writer"]["symbol"]},
        "readers": [{"path": r["path"], "symbol": r["symbol"]} for r in t["readers"]],
        "dq_rules": [r["name"] for r in t["dq_rules"]],
        "lineage": t["lineage"],
        "lessons": t["lessons"],
    }
    return out


def to_files(repo: Path, model: dict) -> dict[str, str]:
    """Relative path -> file content for everything the generator owns."""
    files: dict[str, str] = {}
    base_tables = [t for t in model["tables"] if t["layer"] != "serving"]
    for t in model["tables"]:
        if t["layer"] == "serving":
            base = next(b for b in base_tables if b["id"] == t["of"])
            t = {
                **t,
                "columns": [{**c, "description": c.get("description")} for c in base["columns"]],
                "keys": base["keys"],
                "readers": [],
                "dq_rules": [],
                "lessons": [],
            }
            t["lineage"] = {"upstream": t["lineage"]["upstream"], "downstream": []}
        files[f"{HUB}/tables/{t['id']}.yaml"] = yaml.safe_dump(
            card_yaml(t), allow_unicode=True, sort_keys=False, width=100
        )
    site = {k: v for k, v in model.items() if k not in ("problems", "warnings")}
    by_id = {t["id"]: t for t in base_tables}
    site["tables"] = [_site_table(t, by_id.get(t.get("of", ""))) for t in model["tables"]]
    files[OUT_JSON] = json.dumps(site, ensure_ascii=False, separators=(",", ":")) + "\n"
    return files


def _site_table(t: dict, base: dict | None) -> dict:
    """A serving view shows the columns of the table it exposes; masked ones are flagged in the UI."""
    if t["layer"] != "serving" or base is None:
        return t
    return {
        "columns": base["columns"],
        "keys": base["keys"],
        "readers": [],
        "dq_rules": [],
        "lessons": [],
        "contracts": [],
        "partition_by": [],
        "built_by": [],
        "source": None,
        "mode": None,
        "sample": [],
        **t,
    }


def write(repo: Path, files: dict[str, str]) -> None:
    tdir = repo / HUB / "tables"
    tdir.mkdir(parents=True, exist_ok=True)
    for old in tdir.glob("*.yaml"):
        if f"{HUB}/tables/{old.name}" not in files:
            old.unlink()
    for rel, content in files.items():
        p = repo / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(content, encoding="utf8")


def stale(repo: Path, files: dict[str, str]) -> list[str]:
    out = []
    for rel, content in files.items():
        p = repo / rel
        if not p.exists() or p.read_text(encoding="utf8") != content:
            out.append(rel)
    tdir = repo / HUB / "tables"
    if tdir.exists():
        out += [
            f"{HUB}/tables/{p.name} (no longer generated)"
            for p in tdir.glob("*.yaml")
            if f"{HUB}/tables/{p.name}" not in files
        ]
    return out
