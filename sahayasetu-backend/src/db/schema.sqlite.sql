-- SahayaSetu schema (SQLite; used for development and small deployments).
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student','admin')),
  institution TEXT, email_verified INTEGER NOT NULL DEFAULT 0, totp_secret TEXT, totp_enabled INTEGER NOT NULL DEFAULT 0,
  referral_code TEXT, referred_by_code TEXT, whatsapp_number TEXT, whatsapp_opt_in INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS student_profiles (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  age INTEGER, state TEXT, district TEXT, gender TEXT, category TEXT, disability_status TEXT,
  education_level TEXT, course TEXT, degree TEXT, branch TEXT, year_of_study TEXT, college_type TEXT, percentage REAL, cgpa REAL,
  annual_income INTEGER, income_certificate_available TEXT, parent_occupation TEXT, hostel_status TEXT, employment_status TEXT,
  institution TEXT, occupation TEXT, ration_card TEXT, land_hectares REAL, residence_area TEXT, flags_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS schemes (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, provider TEXT NOT NULL, type TEXT NOT NULL CHECK (type IN ('scholarship','government')),
  subtype TEXT, field_of_study TEXT, description TEXT NOT NULL, benefits TEXT NOT NULL, amount_label TEXT NOT NULL, amount_value INTEGER NOT NULL DEFAULT 0,
  deadline TEXT, official_url TEXT NOT NULL, application_process TEXT, renewal_info TEXT, last_verified TEXT,
  is_popular INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1,
  states_json TEXT, courses_json TEXT, categories_json TEXT, genders_json TEXT, education_levels_json TEXT, year_of_study_json TEXT,
  hostel_status_json TEXT, employment_status_json TEXT, college_types_json TEXT, documents_json TEXT NOT NULL DEFAULT '[]',
  special_flags_json TEXT, special_conditions_json TEXT, exam_tags_json TEXT,
  disability_required INTEGER, min_age INTEGER, max_age INTEGER, min_percentage REAL, min_cgpa REAL, max_income INTEGER,
  requires_income_certificate INTEGER NOT NULL DEFAULT 0,
  level TEXT, theme TEXT, audiences_json TEXT, occupations_json TEXT, ration_cards_json TEXT, residence_areas_json TEXT,
  requires_land_ownership INTEGER NOT NULL DEFAULT 0, max_land_hectares REAL, excluded_flags_json TEXT,
  criteria_incomplete INTEGER NOT NULL DEFAULT 0, source_note TEXT, verified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS saved_schemes (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, scheme_id TEXT NOT NULL REFERENCES schemes(id) ON DELETE CASCADE,
  saved_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(user_id, scheme_id)
);
CREATE TABLE IF NOT EXISTS applications (
  id TEXT PRIMARY KEY, reference_id TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scheme_id TEXT NOT NULL REFERENCES schemes(id) ON DELETE CASCADE, status TEXT NOT NULL DEFAULT 'Not Started', notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(user_id, scheme_id)
);
CREATE TABLE IF NOT EXISTS application_status_history (
  id TEXT PRIMARY KEY, application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE, status TEXT NOT NULL, note TEXT,
  changed_by_role TEXT NOT NULL DEFAULT 'student', created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, application_id TEXT REFERENCES applications(id) ON DELETE SET NULL,
  scheme_id TEXT NOT NULL REFERENCES schemes(id) ON DELETE CASCADE, doc_name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Need to Obtain',
  file_url TEXT, storage_key TEXT, original_filename TEXT, mime_type TEXT, file_size_bytes INTEGER,
  verified INTEGER NOT NULL DEFAULT 0, rejected INTEGER NOT NULL DEFAULT 0, rejection_reason TEXT, verified_by_user_id TEXT, verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(user_id, scheme_id, doc_name)
);
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, type TEXT NOT NULL, message TEXT NOT NULL,
  read INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS feedback (
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE SET NULL, message TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS email_verification_tokens (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, token TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY, actor_id TEXT REFERENCES users(id) ON DELETE SET NULL, actor_name TEXT, action TEXT NOT NULL,
  target_type TEXT, target_id TEXT, details TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS testimonials (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, scheme_id TEXT REFERENCES schemes(id) ON DELETE SET NULL, quote TEXT NOT NULL,
  approved INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  before_values TEXT NOT NULL, after_values TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','applied','rejected','conflict')),
  checked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), decided_at TEXT, decided_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_scholarship_updates_status ON scholarship_updates(status, checked_at);
