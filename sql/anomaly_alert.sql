-- Daily anomaly check: the evaluation day plus the 28 days before it. Run with the read-only user.
-- OFFSET: 0 = the latest day in the data. Set it to e.g. 40 to replay an earlier day when demoing.
WITH a AS (SELECT anchor_date - 0 AS d FROM v_data_anchor),
days AS (SELECT generate_series(a.d - 28, a.d, interval '1 day')::date AS day FROM a)
SELECT days.day::text AS day,
       COUNT(o.order_id) FILTER (WHERE o.status = 'completed')   AS orders,
       COALESCE(SUM(o.net_amount), 0)                            AS net_revenue,
       (days.day = (SELECT d FROM a))                            AS is_latest
FROM days
LEFT JOIN v_orders o ON o.order_date = days.day
GROUP BY days.day
ORDER BY days.day;
