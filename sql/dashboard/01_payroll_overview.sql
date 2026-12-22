-- מה הקובץ: שאילתה: כמה מגיע לסוכנים בכל חודש.
-- למה הוא כאן: המספרים הראשונים שמנהל רוצה לראות.

-- Payroll overview: what agents are owed per month (counters + trend line).
-- Replace ${catalog} / schema names with yours, e.g. workspace.dev_<user>_commissions_serving
SELECT
  pay_period,
  round(sum(gross_commission), 2)        AS gross_commission,
  round(sum(chargeback_deductions), 2)   AS chargebacks,
  round(sum(net_commission), 2)          AS net_commission,
  count(DISTINCT agent_id)               AS paid_agents
FROM ${catalog}.commissions_serving.gold_agent_commission_summary
GROUP BY pay_period
ORDER BY pay_period;
