-- UPSC Syllabus Tracker — Cloudflare D1 Schema
-- Lightweight design: syllabus microtopics are bundled in app code,
-- so D1 only stores users, sessions, progress, and admin P/M/P+M overrides.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  optional_subject_id TEXT,
  created_at TEXT NOT NULL,
  completed_core_at TEXT,
  completed_all_at TEXT,
  last_active_at TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_progress (
  user_id TEXT NOT NULL,
  topic_id TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
  revisions INTEGER NOT NULL DEFAULT 0 CHECK (revisions >= 0),
  last_visited TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, topic_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS topic_tag_overrides (
  topic_id TEXT PRIMARY KEY,
  exam TEXT NOT NULL CHECK (exam IN ('P', 'M', 'P+M')),
  updated_by TEXT NOT NULL,
  updated_by_name TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tag_audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  topic_id TEXT NOT NULL,
  old_exam TEXT NOT NULL CHECK (old_exam IN ('P', 'M', 'P+M')),
  new_exam TEXT NOT NULL CHECK (new_exam IN ('P', 'M', 'P+M')),
  changed_by TEXT NOT NULL,
  changed_by_name TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  changed_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_progress_user ON user_progress(user_id);
CREATE INDEX IF NOT EXISTS idx_progress_user_done ON user_progress(user_id, done);
CREATE INDEX IF NOT EXISTS idx_audit_changed_at ON tag_audit_log(changed_at DESC);
