# Entity-Relationship Diagram

The logical model. Bronze mirrors the sources 1:1 plus lineage columns, so only Silver and Gold are drawn.
Relationships are logical: Delta does not enforce foreign keys, the data quality checks do the guarding.
Full column lists are in [data_dictionary.md](data_dictionary.md).

## Silver: the core model

```mermaid
erDiagram
    DIM_AGENCY ||--o{ DIM_AGENT : employs
    DIM_AGENT ||--o{ DIM_AGENT : "upline / override"
    DIM_AGENT ||--o{ DIM_POLICY : sells
    DIM_PRODUCT ||--o{ DIM_POLICY : "is a"
    DIM_PRODUCT ||--o{ DIM_COMMISSION_PLAN : "priced by"
    DIM_POLICY ||--o{ FACT_COMMISSION_TRANSACTIONS : generates
    DIM_AGENT ||--o{ FACT_COMMISSION_TRANSACTIONS : earns
    FACT_COMMISSION_TRANSACTIONS ||--o| FACT_CHARGEBACKS : "clawed back by"
    DIM_AGENT ||--o{ FACT_PAYMENTS : "paid via"
    DIM_POLICY ||--o{ FACT_PREMIUM_COLLECTIONS : "billed through"
    FX_RATES_DAILY ||--o{ FACT_PREMIUM_COLLECTIONS : "converts (as-of)"
    DIM_AGENT ||--o{ DIM_AGENT_CRM : "known to CRM as"

    DIM_AGENCY { string agency_id PK }
    DIM_AGENT {
        string agent_sk PK "one row per tier period (SCD2)"
        string agent_id "business key"
        string agency_id FK
        string upline_agent_id FK
        boolean is_current
    }
    DIM_AGENT_CRM {
        string agent_crm_sk PK "one row per CRM change (SCD2)"
        string agent_id "business key"
        bigint lsn
        boolean is_erased
    }
    DIM_PRODUCT { string product_id PK }
    DIM_COMMISSION_PLAN {
        string plan_id PK
        string product_id FK
        string agent_tier
        string transaction_type
    }
    DIM_POLICY {
        string policy_id PK
        string agent_id FK
        string product_id FK
        double annual_premium
    }
    FACT_COMMISSION_TRANSACTIONS {
        string transaction_id PK
        string policy_id FK
        string agent_id FK
        string pay_period
    }
    FACT_CHARGEBACKS {
        string chargeback_id PK
        string original_transaction_id FK
        string agent_id FK
        double chargeback_amount "always negative"
    }
    FACT_PAYMENTS {
        string payment_id PK
        string agent_id FK
        string pay_period
    }
    FACT_PREMIUM_COLLECTIONS {
        string event_id PK
        string policy_id FK
        string billing_period
        double amount_usd
    }
    FX_RATES_DAILY {
        date rate_date PK
        string quote_currency PK
        double rate
    }
```

## Gold: which Silver tables feed which mart

```mermaid
flowchart LR
    T[fact_commission_transactions] --> ACS[agent_commission_summary]
    C[fact_chargebacks] --> ACS
    A[dim_agent] --> ACS
    T & C & A --> CE[chargeback_exposure]
    P[fact_payments] --> PRS[payment_run_summary]
    A --> PRS
    AG[dim_agency] --> PRS
    ACS --> LB[agent_leaderboard]
    T --> LA[late_adjustments]
    ACS & P & LA --> RR[reconciliation_report]
    POL[dim_policy] & PC[fact_premium_collections] --> PCR[premium_collection_recon]
    A & CRM[dim_agent_crm] --> GR[agent_golden_record]
    A & CRM --> MC[agent_master_conflicts]
    DQ[dq_log] --> PH[pipeline_health]
    BR[Bronze tables] --> PH
```

Grain (one row per): `agent_commission_summary` agent and pay period; `payment_run_summary` pay period and agency;
`chargeback_exposure` and `agent_leaderboard` agent; `late_adjustments` transaction; `reconciliation_report` agent and pay
period; `premium_collection_recon` policy and billing period; `agent_golden_record` agent; `agent_master_conflicts` agent
and conflict type; `pipeline_health` source.
