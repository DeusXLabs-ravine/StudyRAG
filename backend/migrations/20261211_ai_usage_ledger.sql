-- AI usage ledger (Phase 0 of the B2B pivot plan).
-- One row per provider call. Additive and plain SQL: it does not rely on
-- Supabase RLS or auth schemas, so it runs unchanged on self-hosted Postgres.
-- school_id is nullable now; the tenancy phase will start filling it.

CREATE TABLE IF NOT EXISTS ai_usage_ledger (
  id            BIGSERIAL PRIMARY KEY,
  user_id       UUID,
  school_id     UUID,
  feature       TEXT NOT NULL DEFAULT 'unknown',
  provider      TEXT NOT NULL,
  model         TEXT NOT NULL DEFAULT '',
  data_class    TEXT NOT NULL DEFAULT 'student_data'
                CHECK (data_class IN ('student_data', 'teacher_content')),
  input_tokens  INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cached_tokens INTEGER NOT NULL DEFAULT 0,
  estimated     BOOLEAN NOT NULL DEFAULT FALSE,
  est_cost_usd  NUMERIC(12, 6) NOT NULL DEFAULT 0,
  est_cost_ngn  NUMERIC(14, 2) NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_user_time    ON ai_usage_ledger (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ai_usage_school_time  ON ai_usage_ledger (school_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ai_usage_feature_time ON ai_usage_ledger (feature, created_at);
CREATE INDEX IF NOT EXISTS idx_ai_usage_time         ON ai_usage_ledger (created_at);
