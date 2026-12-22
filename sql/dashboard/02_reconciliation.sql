-- מה הקובץ: שאילתות: התאמה בין החישוב לתשלום.
-- למה הוא כאן: איתור פערים שאדם צריך לבדוק.

-- Reconciliation: engine vs finance. Real breaks need a human; LATE_ARRIVAL is explained.
-- סיכום לפי תקופה וסטטוס. GROUP BY ALL מקבץ לפי כל העמודות שאינן סכום.
SELECT
  pay_period,
  reconciliation_status,
  count(*)                     AS agent_periods,
  round(sum(abs(variance)), 2) AS abs_variance
FROM ${catalog}.commissions_serving.gold_reconciliation_report
GROUP BY ALL
ORDER BY pay_period, reconciliation_status;

-- 20 הפערים הגדולים ביותר שלא מוסברים.
-- Drill-down: the 20 largest unexplained breaks
SELECT agent_id, agent_name, pay_period, calculated_net_commission, recorded_net_payment,
       variance, late_arrival_amount
FROM ${catalog}.commissions_serving.gold_reconciliation_report
WHERE reconciliation_status IN ('BREAK', 'PAID_WITHOUT_CALCULATION', 'CALCULATED_BUT_NOT_PAID')
ORDER BY abs(variance) DESC
LIMIT 20;
