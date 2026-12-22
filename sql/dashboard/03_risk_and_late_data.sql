-- מה הקובץ: שאילתות: סוכנים בסיכון ונתונים מאוחרים.
-- למה הוא כאן: תצוגה למחלקת הציות (compliance).

-- High chargeback-risk agents (compliance view)
-- סוכנים עם שיעור ביטולים גבוה.
SELECT agent_name, agency_id, tier, new_business_count, chargeback_count,
       round(chargeback_rate, 3) AS chargeback_rate
FROM ${catalog}.commissions_serving.gold_chargeback_exposure
WHERE is_high_risk
ORDER BY chargeback_rate DESC;

-- עמלות מאוחרות שעוד צריך לשלם.
-- Late-arriving commission still to be paid as adjustments
SELECT adjust_in_pay_period, months_late, count(*) AS rows, round(sum(adjustment_amount), 2) AS amount
FROM ${catalog}.commissions_serving.gold_late_adjustments
GROUP BY ALL
ORDER BY adjust_in_pay_period, months_late;
