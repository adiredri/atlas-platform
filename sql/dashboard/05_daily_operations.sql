-- מה הקובץ: שאילתות תפעול יומיות על המקורות והמערכות.
-- למה הוא כאן: האם כל מקור הגיע, והאם המערכות מסכימות ביניהן.

-- Daily operations page (ADR 0012-0014): did every source deliver, and do the systems agree?

-- QUALIFY מסנן לפי פונקציית חלון: נשארת רק הבדיקה האחרונה של כל יום ומקור.
-- Delivery SLA: one row per source per day, latest check wins
SELECT run_date, source, critical, status
FROM ${catalog}.commissions_bronze.source_deliveries
QUALIFY row_number() OVER (PARTITION BY run_date, source ORDER BY checked_at DESC) = 1
ORDER BY run_date DESC, critical DESC, source;

-- גביה מול חיוב, לפי חודש וסטטוס.
-- Premium collections vs Policy Admin billing, per month and status
SELECT billing_period, recon_status, count(*) AS policies,
       round(sum(expected_usd), 2) AS expected_usd,
       round(sum(collected_usd), 2) AS collected_usd,
       round(sum(difference_usd), 2) AS difference_usd
FROM ${catalog}.commissions_gold.premium_collection_recon
GROUP BY ALL
ORDER BY billing_period DESC, policies DESC;

-- גביות לפי מטבע וגיל השער.
-- Collections by currency, with the FX rate age used for conversion
SELECT event_date, currency, fx_provider, max(fx_age_days) AS max_rate_age_days,
       round(sum(net_collected_usd), 2) AS net_collected_usd
FROM ${catalog}.commissions_silver.fact_premium_collections
GROUP BY ALL
ORDER BY event_date DESC, currency;

-- השוואה בין שני ספקי השערים.
-- FX providers side by side: divergence above 2% is a warning
SELECT rate_date, quote_currency, vendor_rate, api_rate, provider_divergence
FROM ${catalog}.commissions_silver.fx_rates_daily
WHERE api_rate IS NOT NULL
ORDER BY rate_date DESC, quote_currency;

-- קונפליקטים פתוחים בין AMS ל-CRM.
-- Master data: open AMS vs CRM conflicts for the data steward
SELECT conflict_type, count(*) AS agents
FROM ${catalog}.commissions_gold.agent_master_conflicts
GROUP BY ALL
ORDER BY agents DESC;
