# Architecture

## Medallion pipeline

```mermaid
flowchart LR
    subgraph Source["Simulated source systems (19:30)"]
        PAS["Policy Admin + finance<br/>CSV: policies, transactions,<br/>chargebacks, payments"]
        GW["Payments gateway<br/>JSON events, at-least-once"]
        CRM["Agent CRM<br/>CDC feed"]
        FX["FX vendor file + ECB API"]
        REF["Reference snapshots<br/>agencies, agents, tiers,<br/>products, plans"]
    end

    PAS & GW & CRM & FX & REF --> RAW[("Landing volume<br/>_SUCCESS marker per delivery")]
    RAW --> BRONZE[("Bronze<br/>as delivered + lineage")]
    BRONZE --> SILVER[("Silver<br/>typed, deduplicated, SCD2,<br/>DQ-checked, quarantine")]
    SILVER --> GOLD[("Gold<br/>10 business tables")]
    GOLD --> DASH["AI/BI dashboard<br/>Commissions operations"]
    SILVER & GOLD --> SERVING["Serving views<br/>PII masked, rows filtered"]
    SERVING --> BI["Analysts / SQL / BI"]
```

## Orchestration (20:00 Asia/Jerusalem)

```mermaid
flowchart LR
    S{check_sources} --> A[ingest_policy_admin]
    S --> B[ingest_payment_events]
    S --> C{crm_delivered?} -- yes --> D[ingest_crm_cdc]
    S --> E[ingest_fx_rates]
    A & B & D & E --> SI[silver_transform]
    SI --> G[gold_aggregate]
    SI --> Q[dq_gate]
    SI --> H[pipeline_health]
    G & Q --> GOV[apply_governance]
```

Which module does what, table by table: [data_dictionary.md](data_dictionary.md) and [erd.md](erd.md).
Practice breaking it: [failure_drills_he.md](failure_drills_he.md). Growing it: [scaling_100x_he.md](scaling_100x_he.md).

## Why medallion + Delta

- **Bronze is dumb on purpose.** No cleaning, no dedup — just raw source data landed with lineage columns (`_ingested_at`, `_source_file`). If a bug is found in a downstream transformation next month, Silver can be rebuilt from Bronze without re-pulling from source systems.
- **Silver is where trust is built.** Deduplication, type coercion, enum validation, and the SCD2 `dim_agent` all live here, gated by the data-quality framework in [`src/commissions_pipeline/dq`](../src/commissions_pipeline/dq). Rows that fail a hard check are quarantined to `silver/_quarantine/<table>` rather than silently dropped or silently "fixed."
- **Gold is business logic, not more cleaning.** Aggregations read from Silver (and from other Gold tables, such as the leaderboard from the commission summary). `pipeline_health` also reads Bronze, for freshness.
- **Delta Lake** gives ACID writes, time travel, and schema enforcement — the same format whether you're running this on a laptop, in Docker, or on Databricks with Unity Catalog.

## Cloud deployment target (Azure)

Written in Terraform and not applied: it costs money. Today the platform runs on Databricks Free Edition (ADR 0004).

```mermaid
flowchart TB
    subgraph Azure["Azure Subscription"]
        subgraph RG["Resource Group"]
            ADLS[("ADLS Gen2\nHierarchical namespace\nraw + lakehouse containers")]
            KV["Key Vault\nsecrets, service principal creds"]
            DBX["Azure Databricks Workspace\n(Premium — Unity Catalog)"]
        end
    end

    GHA["GitHub Actions"] -- "OIDC (no stored secrets)" --> Azure
    GHA -- "Databricks Asset Bundle deploy" --> DBX
    DBX -- "Storage Blob Data Contributor\n(managed identity)" --> ADLS
    DBX -. "secret scope backed by" .-> KV
```

Infra is defined once in [`infra/terraform`](../infra/terraform) and deployed identically to dev/staging/prod by varying `-var-file`. The Databricks *jobs* (the actual bronze/silver/gold tasks and their schedule) are defined separately as a [Databricks Asset Bundle](../databricks.yml) — infra and workload are deployed independently, which is the standard split on a real data platform team.

## Local development

Same code, same Delta format, zero cloud dependency:

```mermaid
flowchart LR
    Gen["generate_synthetic_data.py"] --> Raw["data/raw (CSV)"]
    Raw --> BronzeJob["bronze_ingest.py"] --> Bronze["data/bronze (Delta)"]
    Bronze --> SilverJob["run_silver.py"] --> Silver["data/silver (Delta)"]
    Silver --> GoldJob["run_gold.py"] --> Gold["data/gold (Delta)"]
```

Setting `LAKEHOUSE_ROOT=abfss://lakehouse@<storage>.dfs.core.windows.net` (or a Unity Catalog volume path) points the exact same code at Azure — see [`config.py`](../src/commissions_pipeline/config.py).
