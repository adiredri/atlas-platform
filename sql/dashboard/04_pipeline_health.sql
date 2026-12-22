-- מה הקובץ: שאילתות תפעול: האם אפשר לסמוך על המספרים.
-- למה הוא כאן: מסך של מהנדס תורן.

-- Operations page: can I trust today's numbers?
-- מצב כל מקור, הגרועים קודם.
SELECT source, owner, status, hours_since_ingest, freshness_sla_hours,
       rows_last_run, dq_errors_latest_run, dq_warnings_latest_run, checked_at
FROM ${catalog}.commissions_gold.pipeline_health
ORDER BY CASE status WHEN 'FAILING' THEN 0 WHEN 'STALE' THEN 1 WHEN 'WARN' THEN 2 ELSE 3 END, source;

-- כמה שורות נכשלו בכל יום.
-- Data-quality trend: failing checks per day
SELECT date(run_timestamp) AS day, table_name, check_name, severity,
       sum(failing_rows) AS failing_rows
FROM ${catalog}.commissions_silver.dq_log
WHERE NOT passed
GROUP BY ALL
ORDER BY day DESC;
