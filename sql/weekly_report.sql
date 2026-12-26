-- Weekly KPI report: last 7 days of data vs the 7 days before, relative to the data anchor date.
-- Deterministic SQL, no AI involved, so the numbers cannot be misquoted. Run with the read-only user.
WITH a AS (SELECT anchor_date AS d FROM v_data_anchor),
cur AS (
  SELECT COALESCE(SUM(net_amount),0) AS net, COALESCE(SUM(gross_amount),0) AS gross,
         COALESCE(SUM(refund_amount),0) AS refunds, COUNT(*) FILTER (WHERE status='completed') AS orders
  FROM v_orders, a WHERE order_date > a.d - 7 AND order_date <= a.d),
prev AS (
  SELECT COALESCE(SUM(net_amount),0) AS net, COUNT(*) FILTER (WHERE status='completed') AS orders
  FROM v_orders, a WHERE order_date > a.d - 14 AND order_date <= a.d - 7),
top_region AS (
  SELECT region FROM v_orders, a WHERE order_date > a.d - 7 AND order_date <= a.d
  GROUP BY region ORDER BY SUM(net_amount) DESC LIMIT 1),
top_cat AS (
  SELECT category FROM v_order_items, a WHERE order_date > a.d - 7 AND order_date <= a.d
  GROUP BY category ORDER BY SUM(gross_line_amount) DESC LIMIT 1)
SELECT a.d AS week_ending, cur.net, prev.net AS prev_net, cur.gross, cur.refunds,
       cur.orders, prev.orders AS prev_orders,
       top_region.region AS top_region, top_cat.category AS top_category
FROM a, cur, prev, top_region, top_cat;
