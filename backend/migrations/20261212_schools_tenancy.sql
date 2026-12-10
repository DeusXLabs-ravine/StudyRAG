-- Phase 1A: school tenancy, teacher-managed students, approved question banks.
-- Additive and plain SQL (no RLS dependency) so it runs unchanged on
-- self-hosted Postgres later. Existing B2C users keep school_id NULL.

CREATE TABLE IF NOT EXISTS schools (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,            -- short slug typed at student login
  monthly_budget_usd NUMERIC(12,2),     -- NULL = uncapped
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  subject TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_departments_school ON departments (school_id);

CREATE TABLE IF NOT EXISTS school_members (
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('school_admin', 'teacher', 'student')),
  department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
  display_name TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (school_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_school_members_user ON school_members (user_id);
CREATE INDEX IF NOT EXISTS idx_school_members_dept ON school_members (department_id);

-- Username + PIN sign-in for students without email. PIN is scrypt-hashed.
CREATE TABLE IF NOT EXISTS student_credentials (
  user_id UUID PRIMARY KEY,
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  username TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  pin_must_change BOOLEAN NOT NULL DEFAULT TRUE,
  failed_attempts INT NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (school_id, username)
);

CREATE TABLE IF NOT EXISTS question_banks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  subject TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'in_review', 'approved', 'retired')),
  version INT NOT NULL DEFAULT 1,
  source_provenance TEXT,                         -- who wrote it / where it came from
  original_content_attested BOOLEAN NOT NULL DEFAULT FALSE,  -- no verbatim exam-board content
  created_by UUID,
  approved_by UUID,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_question_banks_school ON question_banks (school_id, status);

CREATE TABLE IF NOT EXISTS question_bank_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bank_id UUID NOT NULL REFERENCES question_banks(id) ON DELETE CASCADE,
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  question JSONB NOT NULL,        -- same shape as questions_json entries
  ao_tag TEXT,
  topic TEXT,
  flagged_verbatim BOOLEAN NOT NULL DEFAULT FALSE,
  position INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_bank_items_bank ON question_bank_items (bank_id, position);

CREATE TABLE IF NOT EXISTS bank_assignments (
  bank_id UUID NOT NULL REFERENCES question_banks(id) ON DELETE CASCADE,
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  department_id UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (bank_id, department_id)
);

CREATE TABLE IF NOT EXISTS consent_log (
  id BIGSERIAL PRIMARY KEY,
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  user_id UUID,
  kind TEXT NOT NULL,             -- e.g. 'school_dpa', 'guardian_consent_warranty'
  text_version TEXT NOT NULL,
  accepted_by UUID,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_consent_school ON consent_log (school_id, kind);

-- Which school a quiz attempt belongs to (for department results).
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS school_id UUID;
ALTER TABLE quiz_sessions ADD COLUMN IF NOT EXISTS school_id UUID;
ALTER TABLE quiz_sessions ADD COLUMN IF NOT EXISTS bank_id UUID;
CREATE INDEX IF NOT EXISTS idx_quiz_sessions_school ON quiz_sessions (school_id, bank_id);
