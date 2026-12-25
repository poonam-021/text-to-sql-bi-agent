-- Run as a superuser, e.g.: createdb shopdb && psql shopdb -f schema.sql
CREATE TABLE customers (
    customer_id  SERIAL PRIMARY KEY,
    email        TEXT,
    full_name    TEXT,
    region       TEXT,            -- contains NULLs on purpose
    signup_date  DATE NOT NULL
);

CREATE TABLE products (
    product_id   SERIAL PRIMARY KEY,
    name         TEXT NOT NULL,
    category     TEXT NOT NULL,
    unit_price   NUMERIC(10,2) NOT NULL
);

CREATE TABLE orders (
    order_id     SERIAL PRIMARY KEY,
    customer_id  INT REFERENCES customers(customer_id),
    order_date   DATE NOT NULL,
    status       TEXT NOT NULL    -- 'completed', 'cancelled', 'pending'
);

CREATE TABLE order_items (
    order_item_id SERIAL PRIMARY KEY,
    order_id      INT REFERENCES orders(order_id),
    product_id    INT REFERENCES products(product_id),
    quantity      INT NOT NULL,
    unit_price    NUMERIC(10,2) NOT NULL   -- price at time of sale
);

CREATE TABLE refunds (
    refund_id    SERIAL PRIMARY KEY,
    order_id     INT REFERENCES orders(order_id),
    refund_date  DATE NOT NULL,
    amount       NUMERIC(10,2) NOT NULL
);

-- Log table the agent workflow writes to (used later for evaluation and monitoring)
CREATE TABLE agent_query_log (
    log_id        SERIAL PRIMARY KEY,
    asked_at      TIMESTAMPTZ DEFAULT now(),
    question      TEXT,
    generated_sql TEXT,
    succeeded     BOOLEAN,
    error_message TEXT
);

-- Read-only user for n8n: the AI can never modify data
CREATE ROLE n8n_readonly LOGIN PASSWORD 'change_me';
GRANT CONNECT ON DATABASE shopdb TO n8n_readonly;
GRANT USAGE ON SCHEMA public TO n8n_readonly;
GRANT SELECT ON customers, products, orders, order_items, refunds TO n8n_readonly;
-- Deliberately NO access to agent_query_log; logging uses a separate credential.
