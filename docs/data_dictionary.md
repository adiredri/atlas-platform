# Data dictionary

Every table of the platform, by layer. On Databricks the schemas are `commissions_bronze`, `commissions_silver`,
`commissions_gold` and `commissions_serving` (the `dev` target prefixes them with `dev_<user>_`). Locally they are the
folders `data/bronze`, `data/silver`, `data/gold`, where `dq_log` is `_dq_log` and `quarantine_x` is `_quarantine/x`.
Column types are what the live tables declare. See also [erd.md](erd.md) and [architecture.md](architecture.md).

## Bronze
Source columns are all `string` on purpose (ADR 0007). Every Bronze table with rows from a file also carries `_source_file`, `_ingested_at` and `_ingest_run_id`.

### `bronze.agencies`

Full snapshot from the agency management system (AMS). Overwritten each load.

| Column | Type | Notes |
|---|---|---|
| `agency_id` | string |  |
| `agency_name` | string |  |
| `agency_type` | string |  |
| `region` | string |  |
| `_source_file` | string | Full path of the file the row came from |
| `_ingested_at` | timestamp | When Bronze received the row |
| `_ingest_run_id` | string | Id of the ingest run |

### `bronze.agents`

AMS agents snapshot (PII: names, email, license number).

| Column | Type | Notes |
|---|---|---|
| `agent_id` | string |  |
| `first_name` | string |  |
| `last_name` | string |  |
| `email` | string |  |
| `hire_date` | string |  |
| `termination_date` | string |  |
| `agent_status` | string |  |
| `license_number` | string |  |
| `license_state` | string |  |
| `agency_id` | string |  |
| `upline_agent_id` | string |  |
| `_source_file` | string | Full path of the file the row came from |
| `_ingested_at` | timestamp | When Bronze received the row |
| `_ingest_run_id` | string | Id of the ingest run |

### `bronze.agent_tier_history`

AMS tier periods per agent.

| Column | Type | Notes |
|---|---|---|
| `agent_id` | string |  |
| `tier` | string |  |
| `effective_start_date` | string |  |
| `effective_end_date` | string |  |
| `is_current` | string | True on the newest version |
| `_source_file` | string | Full path of the file the row came from |
| `_ingested_at` | timestamp | When Bronze received the row |
| `_ingest_run_id` | string | Id of the ingest run |

### `bronze.products`

Product catalog snapshot.

| Column | Type | Notes |
|---|---|---|
| `product_id` | string |  |
| `product_name` | string |  |
| `line_of_business` | string |  |
| `base_commission_rate` | string |  |
| `premium_low` | string |  |
| `premium_high` | string |  |
| `_source_file` | string | Full path of the file the row came from |
| `_ingested_at` | timestamp | When Bronze received the row |
| `_ingest_run_id` | string | Id of the ingest run |

### `bronze.commission_plans`

Commission rates per product, tier and transaction type.

| Column | Type | Notes |
|---|---|---|
| `plan_id` | string |  |
| `product_id` | string |  |
| `agent_tier` | string |  |
| `transaction_type` | string |  |
| `commission_rate` | string |  |
| `effective_start_date` | string |  |
| `effective_end_date` | string |  |
| `_source_file` | string | Full path of the file the row came from |
| `_ingested_at` | timestamp | When Bronze received the row |
| `_ingest_run_id` | string | Id of the ingest run |

### `bronze.policies`

Policy Admin extracts, incremental. A correction re-sends the whole row.

| Column | Type | Notes |
|---|---|---|
| `policy_id` | string |  |
| `policy_number` | string |  |
| `customer_id` | string |  |
| `product_id` | string |  |
| `agent_id` | string |  |
| `issue_date` | string |  |
| `policy_start_date` | string |  |
| `cancel_date` | string |  |
| `annual_premium` | string |  |
| `policy_status` | string |  |
| `_source_file` | string | Full path of the file the row came from |
| `_ingested_at` | timestamp | When Bronze received the row |
| `_ingest_run_id` | string | Id of the ingest run |

### `bronze.commission_transactions`

Commission engine transactions, incremental.

| Column | Type | Notes |
|---|---|---|
| `transaction_id` | string |  |
| `policy_id` | string |  |
| `agent_id` | string |  |
| `product_id` | string |  |
| `transaction_type` | string |  |
| `transaction_date` | string |  |
| `premium_amount` | string |  |
| `commission_rate` | string |  |
| `commission_amount` | string |  |
| `_source_file` | string | Full path of the file the row came from |
| `_ingested_at` | timestamp | When Bronze received the row |
| `_ingest_run_id` | string | Id of the ingest run |

### `bronze.chargebacks`

Claw-backs, incremental.

| Column | Type | Notes |
|---|---|---|
| `chargeback_id` | string |  |
| `original_transaction_id` | string |  |
| `policy_id` | string |  |
| `agent_id` | string |  |
| `chargeback_date` | string |  |
| `chargeback_reason` | string |  |
| `chargeback_amount` | string | Always negative |
| `_source_file` | string | Full path of the file the row came from |
| `_ingested_at` | timestamp | When Bronze received the row |
| `_ingest_run_id` | string | Id of the ingest run |

### `bronze.payments`

Finance payment runs, incremental.

| Column | Type | Notes |
|---|---|---|
| `payment_id` | string |  |
| `agent_id` | string |  |
| `pay_period` | string | `YYYY-MM` the commission belongs to |
| `payment_date` | string |  |
| `gross_commission` | string | New business + renewal + override |
| `chargeback_deductions` | string | Sum of chargebacks (negative) |
| `net_payment_amount` | string |  |
| `payment_status` | string |  |
| `payment_method` | string |  |
| `_source_file` | string | Full path of the file the row came from |
| `_ingested_at` | timestamp | When Bronze received the row |
| `_ingest_run_id` | string | Id of the ingest run |

### `bronze.payment_events`

Gateway events, one raw JSON line per row (Auto Loader).

| Column | Type | Notes |
|---|---|---|
| `_raw` | string | The line exactly as delivered (JSON text) |
| `_source_file` | string | Full path of the file the row came from |
| `_ingested_at` | timestamp | When Bronze received the row |
| `_ingest_run_id` | string | Id of the ingest run |

### `bronze.crm_agent_cdc`

CRM change feed, one raw JSON line per row (Auto Loader). Email and phone of erased agents are redacted (ADR 0040).

| Column | Type | Notes |
|---|---|---|
| `_raw` | string | The line exactly as delivered (JSON text) |
| `_source_file` | string | Full path of the file the row came from |
| `_ingested_at` | timestamp | When Bronze received the row |
| `_ingest_run_id` | string | Id of the ingest run |

### `bronze.fx_rates`

Exchange rates per provider, as received.

| Column | Type | Notes |
|---|---|---|
| `rate_date` | date |  |
| `base_currency` | string |  |
| `quote_currency` | string |  |
| `rate` | double |  |
| `provider` | string |  |
| `published_date` | date |  |
| `_source_file` | string | Full path of the file the row came from |
| `_ingested_at` | timestamp | When Bronze received the row |
| `_ingest_run_id` | string | Id of the ingest run |

### `bronze.ingest_log`

File manifest of the CSV ingestion: a file (full path) is loaded once.

| Column | Type | Notes |
|---|---|---|
| `table_name` | string |  |
| `file_name` | string |  |
| `file_path` | string |  |
| `row_count` | bigint |  |
| `ingested_at` | string |  |
| `run_id` | string |  |

### `bronze.source_deliveries`

Sensor audit: one row per source per check. `status`: `ARRIVED`, `MISSING_CRITICAL`, `MISSING_OPTIONAL`, `NOT_EXPECTED`.

| Column | Type | Notes |
|---|---|---|
| `run_date` | date |  |
| `source` | string |  |
| `system` | string |  |
| `critical` | boolean |  |
| `expected` | boolean |  |
| `arrived` | boolean |  |
| `status` | string | See the table description |
| `checked_at` | timestamp |  |
| `run_id` | string |  |

## Silver

### `silver.dim_agency`

One row per agency.

| Column | Type | Notes |
|---|---|---|
| `agency_id` | string |  |
| `agency_name` | string |  |
| `agency_type` | string |  |
| `region` | string |  |

### `silver.dim_agent`

One row per agent per tier period (SCD type 2).

| Column | Type | Notes |
|---|---|---|
| `agent_id` | string |  |
| `first_name` | string |  |
| `last_name` | string |  |
| `email` | string |  |
| `hire_date` | date |  |
| `termination_date` | date |  |
| `agent_status` | string |  |
| `license_number` | string |  |
| `license_state` | string |  |
| `agency_id` | string |  |
| `upline_agent_id` | string |  |
| `tier` | string |  |
| `effective_start_date` | date |  |
| `effective_end_date` | date |  |
| `is_current` | boolean | True on the newest version |
| `agent_sk` | string | Surrogate key: one per agent per tier period |

### `silver.dim_agent_crm`

One row per agent per CRM change (SCD type 2 built from CDC, ordered by `lsn`).

| Column | Type | Notes |
|---|---|---|
| `agent_crm_sk` | string | Surrogate key: one per agent per CRM version |
| `agent_id` | string |  |
| `email` | string |  |
| `phone` | string |  |
| `agent_status` | string |  |
| `agency_id` | string |  |
| `op` | string | `r` snapshot, `c` create, `u` update, `d` delete |
| `lsn` | bigint | CRM log sequence number, the true order of changes |
| `valid_from` | timestamp | When this version started |
| `valid_to` | timestamp | When the next version started (null = current) |
| `is_current` | boolean | True on the newest version |
| `is_deleted` | boolean | This version is the CRM delete (tombstone) |
| `is_erased` | boolean | The agent asked to be erased: no email or phone in any version |
| `_bronze_ingested_at` | timestamp | Carried from Bronze; the incremental watermark |

### `silver.dim_product`

One row per product.

| Column | Type | Notes |
|---|---|---|
| `product_id` | string |  |
| `product_name` | string |  |
| `line_of_business` | string |  |
| `base_commission_rate` | double |  |
| `premium_low` | double |  |
| `premium_high` | double |  |

### `silver.dim_commission_plan`

One row per plan version.

| Column | Type | Notes |
|---|---|---|
| `plan_id` | string |  |
| `product_id` | string |  |
| `agent_tier` | string |  |
| `transaction_type` | string |  |
| `commission_rate` | double |  |
| `effective_start_date` | date |  |
| `effective_end_date` | date |  |

### `silver.dim_policy`

One row per policy, latest version wins.

| Column | Type | Notes |
|---|---|---|
| `policy_id` | string |  |
| `policy_number` | string |  |
| `customer_id` | string |  |
| `product_id` | string |  |
| `agent_id` | string |  |
| `issue_date` | date |  |
| `policy_start_date` | date |  |
| `cancel_date` | date |  |
| `annual_premium` | double |  |
| `policy_status` | string |  |
| `_bronze_ingested_at` | timestamp | Carried from Bronze; the incremental watermark |
| `_source_file` | string | Full path of the file the row came from |

### `silver.fact_commission_transactions`

One row per transaction. Partitioned by `pay_period`.

| Column | Type | Notes |
|---|---|---|
| `transaction_id` | string |  |
| `policy_id` | string |  |
| `agent_id` | string |  |
| `product_id` | string |  |
| `transaction_type` | string |  |
| `transaction_date` | date |  |
| `premium_amount` | double |  |
| `commission_rate` | double |  |
| `commission_amount` | double |  |
| `_bronze_ingested_at` | timestamp | Carried from Bronze; the incremental watermark |
| `_source_file` | string | Full path of the file the row came from |
| `pay_period` | string | `YYYY-MM` the commission belongs to |
| `landed_month` | string | `YYYY-MM` the source actually sent the row (from the landing folder) |

### `silver.fact_chargebacks`

One row per chargeback.

| Column | Type | Notes |
|---|---|---|
| `chargeback_id` | string |  |
| `original_transaction_id` | string |  |
| `policy_id` | string |  |
| `agent_id` | string |  |
| `chargeback_date` | date |  |
| `chargeback_reason` | string |  |
| `chargeback_amount` | double | Always negative |
| `_bronze_ingested_at` | timestamp | Carried from Bronze; the incremental watermark |
| `_source_file` | string | Full path of the file the row came from |
| `pay_period` | string | `YYYY-MM` the commission belongs to |
| `landed_month` | string | `YYYY-MM` the source actually sent the row (from the landing folder) |

### `silver.fact_payments`

One row per payment.

| Column | Type | Notes |
|---|---|---|
| `payment_id` | string |  |
| `agent_id` | string |  |
| `pay_period` | string | `YYYY-MM` the commission belongs to |
| `payment_date` | date |  |
| `gross_commission` | double | New business + renewal + override |
| `chargeback_deductions` | double | Sum of chargebacks (negative) |
| `net_payment_amount` | double |  |
| `payment_status` | string |  |
| `payment_method` | string |  |
| `_bronze_ingested_at` | timestamp | Carried from Bronze; the incremental watermark |
| `_source_file` | string | Full path of the file the row came from |

### `silver.fact_premium_collections`

One row per gateway event, converted to USD. Partitioned by `billing_period`.

| Column | Type | Notes |
|---|---|---|
| `event_id` | string |  |
| `event_type` | string |  |
| `occurred_at` | timestamp |  |
| `gateway_reference` | string |  |
| `policy_id` | string |  |
| `customer_id` | string |  |
| `billing_period` | string |  |
| `amount` | double |  |
| `currency` | string |  |
| `failure_reason` | string |  |
| `event_date` | date |  |
| `fx_rate` | double | Units of `currency` per 1 USD used for conversion |
| `fx_rate_date` | date |  |
| `fx_provider` | string |  |
| `fx_age_days` | int | Age of that rate on the event day |
| `amount_usd` | double |  |
| `net_collected_usd` | double | Signed: charged +, refunded -, failed 0 |
| `_source_file` | string | Full path of the file the row came from |
| `_bronze_ingested_at` | timestamp | Carried from Bronze; the incremental watermark |

### `silver.fx_rates_daily`

One official rate per day and currency: vendor first, ECB as backup.

| Column | Type | Notes |
|---|---|---|
| `rate_date` | date |  |
| `base_currency` | string |  |
| `quote_currency` | string |  |
| `rate` | double |  |
| `provider` | string |  |
| `vendor_rate` | double |  |
| `api_rate` | double |  |
| `provider_divergence` | double | Gap between the vendor rate and the ECB rate |
| `_bronze_ingested_at` | timestamp | Carried from Bronze; the incremental watermark |

### `silver.dq_log`

Every data quality check of every run, passed or failed.

| Column | Type | Notes |
|---|---|---|
| `table_name` | string |  |
| `check_name` | string |  |
| `description` | string |  |
| `severity` | string | `error` stops the run, `warn` is reported |
| `failing_rows` | bigint | Rows that failed |
| `total_rows` | bigint |  |
| `passed` | boolean | Check result |
| `max_failure_ratio` | double | Tolerated share of failing rows |
| `run_timestamp` | string |  |
| `run_id` | string |  |

### `silver.quarantine_dim_policy`

Policies rejected by a data quality check. Same columns as `dim_policy`.

| Column | Type | Notes |
|---|---|---|
| `policy_id` | string |  |
| `policy_number` | string |  |
| `customer_id` | string |  |
| `product_id` | string |  |
| `agent_id` | string |  |
| `issue_date` | date |  |
| `policy_start_date` | date |  |
| `cancel_date` | date |  |
| `annual_premium` | double |  |
| `policy_status` | string |  |
| `_bronze_ingested_at` | timestamp | Carried from Bronze; the incremental watermark |
| `_source_file` | string | Full path of the file the row came from |

### `silver.quarantine_fact_commission_transactions`

Rejected transactions.

| Column | Type | Notes |
|---|---|---|
| `transaction_id` | string |  |
| `policy_id` | string |  |
| `agent_id` | string |  |
| `product_id` | string |  |
| `transaction_type` | string |  |
| `transaction_date` | date |  |
| `premium_amount` | double |  |
| `commission_rate` | double |  |
| `commission_amount` | double |  |
| `_bronze_ingested_at` | timestamp | Carried from Bronze; the incremental watermark |
| `_source_file` | string | Full path of the file the row came from |
| `pay_period` | string | `YYYY-MM` the commission belongs to |
| `landed_month` | string | `YYYY-MM` the source actually sent the row (from the landing folder) |

### `silver.quarantine_payment_events`

Gateway lines that are not valid events, with the raw text.

| Column | Type | Notes |
|---|---|---|
| `_raw` | string | The line exactly as delivered (JSON text) |
| `_source_file` | string | Full path of the file the row came from |
| `_bronze_ingested_at` | timestamp | Carried from Bronze; the incremental watermark |

## Gold

### `gold.agent_commission_summary`

One row per agent per pay period: what payroll would run on.

| Column | Type | Notes |
|---|---|---|
| `agent_id` | string |  |
| `pay_period` | string | `YYYY-MM` the commission belongs to |
| `new_business_commission` | double |  |
| `renewal_commission` | double |  |
| `override_commission` | double |  |
| `gross_commission` | double | New business + renewal + override |
| `chargeback_deductions` | double | Sum of chargebacks (negative) |
| `net_commission` | double | `gross_commission + chargeback_deductions` |
| `agent_name` | string |  |
| `agency_id` | string |  |
| `tier` | string |  |
| `agent_status` | string |  |

### `gold.payment_run_summary`

One row per pay period per agency: what finance disbursed.

| Column | Type | Notes |
|---|---|---|
| `pay_period` | string | `YYYY-MM` the commission belongs to |
| `agency_id` | string |  |
| `agency_name` | string |  |
| `region` | string |  |
| `num_payments` | bigint |  |
| `total_gross_commission` | double |  |
| `total_chargeback_deductions` | double |  |
| `total_net_paid` | double |  |
| `num_held` | bigint |  |
| `num_failed` | bigint |  |

### `gold.chargeback_exposure`

One row per agent: claw-back risk.

| Column | Type | Notes |
|---|---|---|
| `agent_id` | string |  |
| `new_business_commission` | double |  |
| `new_business_count` | bigint |  |
| `total_chargeback_amount` | double |  |
| `chargeback_count` | bigint |  |
| `chargeback_rate` | double | `total_chargeback_amount / new_business_commission` |
| `is_high_risk` | boolean | `chargeback_rate > 0.25` |
| `agent_name` | string |  |
| `agency_id` | string |  |
| `tier` | string |  |

### `gold.agent_leaderboard`

One row per agent, trailing 12 months.

| Column | Type | Notes |
|---|---|---|
| `agent_id` | string |  |
| `agent_name` | string |  |
| `agency_id` | string |  |
| `tier` | string |  |
| `trailing_12mo_gross_commission` | double |  |
| `trailing_12mo_net_commission` | double |  |
| `trailing_12mo_chargebacks` | double |  |
| `rank` | int | `RANK()` over trailing 12 month net commission |

### `gold.late_adjustments`

Commission that landed after its pay period.

| Column | Type | Notes |
|---|---|---|
| `transaction_id` | string |  |
| `agent_id` | string |  |
| `policy_id` | string |  |
| `transaction_type` | string |  |
| `transaction_date` | date |  |
| `original_pay_period` | string |  |
| `landed_month` | string | `YYYY-MM` the source actually sent the row (from the landing folder) |
| `months_late` | int | Months between the pay period and the landing month |
| `adjustment_amount` | double | Amount owed as an adjustment |
| `adjust_in_pay_period` | string | Payment run that should carry it |

### `gold.reconciliation_report`

Commission engine against finance, per agent and period.

| Column | Type | Notes |
|---|---|---|
| `agent_id` | string |  |
| `pay_period` | string | `YYYY-MM` the commission belongs to |
| `agent_name` | string |  |
| `calculated_net_commission` | double |  |
| `recorded_net_payment` | double |  |
| `payment_status` | string |  |
| `late_arrival_amount` | double | Commission for this period that arrived after it was paid |
| `variance` | double | `recorded_net_payment - calculated_net_commission` |
| `reconciliation_status` | string | `MATCHED`, `LATE_ARRIVAL`, `BREAK` (variance over 1 USD), `CALCULATED_BUT_NOT_PAID`, `PAID_WITHOUT_CALCULATION`, `NOT_DUE` (paid on the 5th of the next month) |

### `gold.premium_collection_recon`

Policy Admin billing against gateway collections, per policy and month.

| Column | Type | Notes |
|---|---|---|
| `billing_period` | string |  |
| `policy_id` | string |  |
| `agent_id` | string |  |
| `due_date` | date |  |
| `in_coverage_window` | boolean | The gateway feed covered the due date |
| `expected_usd` | double | Annual premium / 12 |
| `collected_usd` | double | Charges minus refunds, in USD |
| `difference_usd` | double | `collected_usd - expected_usd` |
| `currency` | string |  |
| `charges` | bigint |  |
| `failures` | bigint |  |
| `refunds` | bigint |  |
| `last_event_date` | date |  |
| `recon_status` | string | `MATCHED`, `SHORT`, `OVER`, `FAILED`, `REFUNDED`, `NOT_BILLED`, `UNEXPECTED_CHARGE`, `ORPHAN_EVENT` |

### `gold.agent_golden_record`

One best record per agent (survivorship: CRM wins contact details, AMS wins status and agency).

| Column | Type | Notes |
|---|---|---|
| `agent_id` | string |  |
| `first_name` | string |  |
| `last_name` | string |  |
| `email` | string |  |
| `phone` | string |  |
| `agent_status` | string |  |
| `agency_id` | string |  |
| `tier` | string |  |
| `hire_date` | date |  |
| `license_state` | string |  |
| `sources` | string | Which systems know the agent |
| `crm_updated_at` | timestamp |  |

### `gold.agent_master_conflicts`

Disagreements between AMS and CRM for a data steward.

| Column | Type | Notes |
|---|---|---|
| `agent_id` | string |  |
| `conflict_type` | string | `MISSING_IN_CRM`, `MISSING_IN_AMS`, `ERASED_IN_CRM`, `STATUS_MISMATCH`, `AGENCY_MISMATCH` |
| `resolution` | string |  |
| `ams_value` | string |  |
| `crm_value` | string |  |
| `crm_updated_at` | timestamp |  |

### `gold.pipeline_health`

One row per source: can today's numbers be trusted? `status`: `FAILING`, `STALE`, `WARN`, `OK`, `NO_DATA`.

| Column | Type | Notes |
|---|---|---|
| `source` | string |  |
| `owner` | string |  |
| `load_type` | string |  |
| `freshness_sla_hours` | int |  |
| `last_ingested_at` | timestamp |  |
| `hours_since_ingest` | double |  |
| `rows_last_run` | bigint |  |
| `bronze_rows` | bigint |  |
| `silver_table` | string |  |
| `dq_errors_latest_run` | int |  |
| `dq_warnings_latest_run` | int |  |
| `status` | string | See the table description |
| `checked_at` | timestamp |  |

## Serving

`commissions_serving` holds one view per published table, named `<layer>_<table>` (for example
`gold_agent_commission_summary`, `silver_dim_agent`): PII columns are masked for readers outside `pii_readers`, and the
agency-level Gold views return only the agencies the reader's group is mapped to (ADR 0010).

### `serving.agency_access`

Row-level security as data: which account group sees which agency.

| Column | Type | Notes |
|---|---|---|
| `group_name` | string | Account group |
| `agency_id` | string | Agency that group may see |

## Lakeflow copy

`commissions_ldp` is filled by the declarative pipeline (`pipelines/commissions_ldp.py`) when it is run: the same flow as
`bronze_*`, Silver and five Gold tables, kept apart for comparison (ADR 0009).
