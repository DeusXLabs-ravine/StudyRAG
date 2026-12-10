-- Phase 2A: exam integrity (server clock, server autosave, attempt log) and remediation.
-- Additive plain SQL. Requires 20261212_schools_tenancy.sql.

ALTER TABLE question_banks ADD COLUMN IF NOT EXISTS time_limit_minutes INT
  CHECK (time_limit_minutes IS NULL OR (time_limit_minutes BETWEEN 1 AND 300));

ALTER TABLE quiz_sessions ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'assignment'
  CHECK (kind IN ('assignment', 'remediation'));
ALTER TABLE quiz_sessions ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE quiz_sessions ADD COLUMN IF NOT EXISTS deadline_at TIMESTAMPTZ;
ALTER TABLE quiz_sessions ADD COLUMN IF NOT EXISTS draft_answers JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE quiz_sessions ADD COLUMN IF NOT EXISTS last_saved_at TIMESTAMPTZ;
ALTER TABLE quiz_sessions ADD COLUMN IF NOT EXISTS save_count INT NOT NULL DEFAULT 0;
ALTER TABLE quiz_sessions ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ;
ALTER TABLE quiz_sessions ADD COLUMN IF NOT EXISTS late BOOLEAN NOT NULL DEFAULT FALSE;

-- One open attempt per student per bank per kind, enforced by the database
-- (two simultaneous "start" requests cannot both create one).
CREATE UNIQUE INDEX IF NOT EXISTS uniq_open_attempt
  ON quiz_sessions (user_id, bank_id, kind)
  WHERE bank_id IS NOT NULL AND submitted_at IS NULL;

CREATE TABLE IF NOT EXISTS attempt_events (
  id BIGSERIAL PRIMARY KEY,
  attempt_id UUID NOT NULL,
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  user_id UUID,
  event TEXT NOT NULL,          -- start, resume, save, submit, late_submit
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  meta JSONB
);
CREATE INDEX IF NOT EXISTS idx_attempt_events ON attempt_events (attempt_id, at);
CREATE INDEX IF NOT EXISTS idx_attempt_events_school ON attempt_events (school_id, at);
