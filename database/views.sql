-- Semantic layer v2. Run as a superuser (postgres) in shopdb. Safe to re-run.
-- Design rules:
--   * Money and unit columns count COMPLETED orders only (0 for cancelled/pending),
--     so a forgotten status filter can no longer inflate or dilute a metric.
--   * Customers are exposed only as a hashed person_key, never as an email.
--   * Column names say what they are (gross_line_amount is gross, not net).
--   * v_order_items has no order_id on purpose: joining line-level to order-level data
--     repeats each order's amount once per line and inflates totals.

DROP VIEW IF EXISTS v_orders;
DROP VIEW IF EXISTS v_order_items;

CREATE VIEW v_orders AS
SELECT o.order_id,
       o.order_date,
       DATE_TRUNC('month', o.order_date)::date AS order_month,
       o.status,
       o.customer_id,
       COALESCE(c.region, 'Unknown') AS region,
       MD5(COALESCE(LOWER(c.email), 'id:' || c.customer_id)) AS person_key,  -- hashed
       CASE WHEN o.status = 'completed' THEN COALESCE(i.gross_amount, 0) ELSE 0 END AS gross_amount,
       CASE WHEN o.status = 'completed' THEN COALESCE(r.refund_amount, 0) ELSE 0 END AS refund_amount,
       CASE WHEN o.status = 'completed'
            THEN COALESCE(i.gross_amount, 0) - COALESCE(r.refund_amount, 0) ELSE 0 END AS net_amount
FROM orders o
JOIN customers c ON c.customer_id = o.customer_id
LEFT JOIN (SELECT order_id, SUM(quantity * unit_price) AS gross_amount
           FROM order_items GROUP BY order_id) i ON i.order_id = o.order_id
LEFT JOIN (SELECT order_id, SUM(amount) AS refund_amount
           FROM refunds GROUP BY order_id) r ON r.order_id = o.order_id;

CREATE VIEW v_order_items AS
SELECT o.order_date,
       DATE_TRUNC('month', o.order_date)::date AS order_month,
       o.status,
       p.category,
       p.name AS product_name,
       CASE WHEN o.status = 'completed' THEN oi.quantity ELSE 0 END AS units_sold,
       CASE WHEN o.status = 'completed' THEN oi.quantity * oi.unit_price ELSE 0 END AS gross_line_amount
FROM order_items oi
JOIN orders o   ON o.order_id = oi.order_id
JOIN products p ON p.product_id = oi.product_id;

CREATE OR REPLACE VIEW v_data_anchor AS
SELECT MAX(order_date) AS anchor_date FROM orders;

GRANT SELECT ON v_orders, v_order_items, v_data_anchor TO n8n_readonly;
