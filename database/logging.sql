-- Run as a superuser (postgres) in shopdb. Safe to re-run.
-- Extra columns for the verification log
ALTER TABLE agent_query_log
  ADD COLUMN IF NOT EXISTS result_preview TEXT,
  ADD COLUMN IF NOT EXISTS answer         TEXT,
  ADD COLUMN IF NOT EXISTS flags          TEXT,
  ADD COLUMN IF NOT EXISTS verified       BOOLEAN,
  ADD COLUMN IF NOT EXISTS final_output   TEXT;

-- A SEPARATE write-only account for logging. The AI agent keeps using n8n_readonly only.
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'n8n_logger') THEN
    CREATE ROLE n8n_logger LOGIN PASSWORD 'LoggerPass123';
  END IF;
END $$;
GRANT CONNECT ON DATABASE shopdb TO n8n_logger;
GRANT USAGE ON SCHEMA public TO n8n_logger;
GRANT INSERT, SELECT ON agent_query_log TO n8n_logger;  -- SELECT is needed because n8n's Insert node uses RETURNING *; still no update or delete
GRANT USAGE, SELECT ON SEQUENCE agent_query_log_log_id_seq TO n8n_logger;

-- Handy review queries (run these yourself in pgAdmin):
--   SELECT asked_at, question, flags FROM agent_query_log WHERE verified = false ORDER BY asked_at DESC;
--   SELECT verified, COUNT(*) FROM agent_query_log GROUP BY verified;
