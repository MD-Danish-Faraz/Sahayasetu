-- SahayaSetu schema (PostgreSQL; production). Generated from schema.sqlite.sql.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student','admin')),
  institution TEXT, email_verified BOOLEAN NOT NULL DEFAULT false, totp_secret TEXT, totp_enabled BOOLEAN NOT NULL DEFAULT false,
  referral_code TEXT, referred_by_code TEXT, whatsapp_number TEXT, whatsapp_opt_in BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT (now()), updated_at TIMESTAMPTZ NOT NULL DEFAULT (now())
);
CREATE TABLE IF NOT EXISTS student_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  age INTEGER, state TEXT, district TEXT, gender TEXT, category TEXT, disability_status TEXT,
  education_level TEXT, course TEXT, degree TEXT, branch TEXT, year_of_study TEXT, college_type TEXT, percentage REAL, cgpa REAL,
  annual_income INTEGER, income_certificate_available TEXT, parent_occupation TEXT, hostel_status TEXT, employment_status TEXT,
  institution TEXT, occupation TEXT, ration_card TEXT, land_hectares REAL, residence_area TEXT, flags_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT (now()), updated_at TIMESTAMPTZ NOT NULL DEFAULT (now())
);
CREATE TABLE IF NOT EXISTS schemes (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, provider TEXT NOT NULL, type TEXT NOT NULL CHECK (type IN ('scholarship','government')),
  subtype TEXT, field_of_study TEXT, description TEXT NOT NULL, benefits TEXT NOT NULL, amount_label TEXT NOT NULL, amount_value INTEGER NOT NULL DEFAULT 0,
  deadline DATE, official_url TEXT NOT NULL, application_process TEXT, renewal_info TEXT, last_verified DATE,
  is_popular BOOLEAN NOT NULL DEFAULT false, active BOOLEAN NOT NULL DEFAULT true,
  states_json JSONB, courses_json JSONB, categories_json JSONB, genders_json JSONB, education_levels_json JSONB, year_of_study_json JSONB,
  hostel_status_json JSONB, employment_status_json JSONB, college_types_json JSONB, documents_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  special_flags_json JSONB, special_conditions_json JSONB, exam_tags_json JSONB,
  disability_required BOOLEAN, min_age INTEGER, max_age INTEGER, min_percentage REAL, min_cgpa REAL, max_income INTEGER,
  requires_income_certificate BOOLEAN NOT NULL DEFAULT false,
  level TEXT, theme TEXT, audiences_json JSONB, occupations_json JSONB, ration_cards_json JSONB, residence_areas_json JSONB,
  requires_land_ownership BOOLEAN NOT NULL DEFAULT false, max_land_hectares REAL, excluded_flags_json JSONB,
  criteria_incomplete BOOLEAN NOT NULL DEFAULT false, source_note TEXT, verified BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT (now()), updated_at TIMESTAMPTZ NOT NULL DEFAULT (now())
);
CREATE TABLE IF NOT EXISTS saved_schemes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, scheme_id TEXT NOT NULL REFERENCES schemes(id) ON DELETE CASCADE,
  saved_at TIMESTAMPTZ NOT NULL DEFAULT (now()), UNIQUE(user_id, scheme_id)
);
CREATE TABLE IF NOT EXISTS applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), reference_id TEXT NOT NULL UNIQUE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scheme_id TEXT NOT NULL REFERENCES schemes(id) ON DELETE CASCADE, status TEXT NOT NULL DEFAULT 'Not Started', notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT (now()), updated_at TIMESTAMPTZ NOT NULL DEFAULT (now()), UNIQUE(user_id, scheme_id)
);
CREATE TABLE IF NOT EXISTS application_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE, status TEXT NOT NULL, note TEXT,
  changed_by_role TEXT NOT NULL DEFAULT 'student', created_at TIMESTAMPTZ NOT NULL DEFAULT (now())
);
CREATE TABLE IF NOT EXISTS documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, application_id UUID REFERENCES applications(id) ON DELETE SET NULL,
  scheme_id TEXT NOT NULL REFERENCES schemes(id) ON DELETE CASCADE, doc_name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Need to Obtain',
  file_url TEXT, storage_key TEXT, original_filename TEXT, mime_type TEXT, file_size_bytes INTEGER,
  verified BOOLEAN NOT NULL DEFAULT false, rejected BOOLEAN NOT NULL DEFAULT false, rejection_reason TEXT, verified_by_user_id UUID, verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT (now()), updated_at TIMESTAMPTZ NOT NULL DEFAULT (now()), UNIQUE(user_id, scheme_id, doc_name)
);
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, type TEXT NOT NULL, message TEXT NOT NULL,
  read BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ NOT NULL DEFAULT (now())
);
CREATE TABLE IF NOT EXISTS feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID REFERENCES users(id) ON DELETE SET NULL, message TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT (now())
);
CREATE TABLE IF NOT EXISTS email_verification_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, token TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL, used BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ NOT NULL DEFAULT (now())
);
CREATE TABLE IF NOT EXISTS audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), actor_id UUID REFERENCES users(id) ON DELETE SET NULL, actor_name TEXT, action TEXT NOT NULL,
  target_type TEXT, target_id TEXT, details JSONB, created_at TIMESTAMPTZ NOT NULL DEFAULT (now())
);
CREATE TABLE IF NOT EXISTS testimonials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT NOT NULL, scheme_id TEXT REFERENCES schemes(id) ON DELETE SET NULL, quote TEXT NOT NULL,
  approved BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ NOT NULL DEFAULT (now())
);
CREATE INDEX IF NOT EXISTS idx_schemes_type ON schemes(type);
CREATE INDEX IF NOT EXISTS idx_schemes_active ON schemes(active);
CREATE INDEX IF NOT EXISTS idx_applications_user ON applications(user_id);
CREATE INDEX IF NOT EXISTS idx_documents_user_scheme ON documents(user_id, scheme_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, read);
CREATE INDEX IF NOT EXISTS idx_audit_log_target ON audit_log(target_type, target_id);

-- Scheduled scholarship source proposals, kept for review and audit.
CREATE TABLE IF NOT EXISTS scholarship_updates (
  id TEXT PRIMARY KEY,
  scheme_id TEXT NOT NULL REFERENCES schemes(id) ON DELETE CASCADE,
  expected_url TEXT NOT NULL, source_url TEXT NOT NULL, evidence TEXT NOT NULL,
  before_values JSONB NOT NULL, after_values JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','applied','rejected','conflict')),
  checked_at TIMESTAMPTZ NOT NULL DEFAULT (now()), decided_at TIMESTAMPTZ, decided_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_scholarship_updates_status ON scholarship_updates(status, checked_at);
