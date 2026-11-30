-- JEKPE schema (created automatically on first start; shown here for DBAs).
-- Records are JSON documents keyed by (col, key). Server-only collections:
-- tokens, audit, reports, outbox, exams. Client collections are listed in server.js.
CREATE TABLE IF NOT EXISTS records (
  col text NOT NULL, key text NOT NULL, data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (col, key));
CREATE INDEX IF NOT EXISTS records_col_idx ON records (col);

-- Ordered migrations: every migration is applied once, in a transaction, by the deployment step.
CREATE TABLE IF NOT EXISTS schema_migrations (
  version integer PRIMARY KEY,
  name text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now());
INSERT INTO schema_migrations (version, name) VALUES (1, 'initial records store') ON CONFLICT DO NOTHING;

-- Useful checks:
--   SELECT col, count(*) FROM records GROUP BY col ORDER BY 2 DESC;
--   SELECT data->>'name', data->>'email', data->>'role' FROM records WHERE col = 'users' LIMIT 20;
