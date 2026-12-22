-- מה הקובץ: כמה עולה כל ריצה של ה-pipeline, מטבלאות המערכת של Databricks.
-- למה הוא כאן: FinOps (ניהול עלויות ענן). תגית domain על המשימה מאפשרת לשייך עלות.

-- Cost per pipeline run, from Databricks system tables (account admin may need to enable
-- the `billing` and `lakeflow` system schemas; availability on Free Edition may be limited).
-- The job is tagged `domain = commissions` in resources/commissions_job.yml, which is what
-- makes cost attributable: tag everything you want to see on a bill.
-- CTE (טבלה זמנית בתוך השאילתה): צריכת DBU (יחידות החיוב) כפול המחיר לפי התאריך.
WITH usage AS (
  -- סיכום לכל ריצה.
  SELECT
    u.usage_metadata.job_id      AS job_id,
    u.usage_metadata.job_run_id  AS run_id,
    u.usage_date,
    u.sku_name,
    u.usage_quantity             AS dbus,
    u.usage_quantity * p.pricing.effective_list.default AS list_cost_usd
  FROM system.billing.usage u
  JOIN system.billing.list_prices p
    ON u.sku_name = p.sku_name
   AND u.usage_start_time >= p.price_start_time
   AND (p.price_end_time IS NULL OR u.usage_start_time < p.price_end_time)
  WHERE u.custom_tags['domain'] = 'commissions'
    AND u.usage_date >= current_date() - INTERVAL 30 DAYS
)
SELECT
  run_id,
  min(usage_date)              AS run_date,
  round(sum(dbus), 3)          AS dbus,
  round(sum(list_cost_usd), 4) AS list_cost_usd
FROM usage
GROUP BY run_id
ORDER BY run_date DESC;

-- Cost per GB processed / per 1k rows is the unit-economics number a Head of Data reports;
-- join run_id to system.lakeflow.job_run_timeline for durations and to pipeline_health for rows.
