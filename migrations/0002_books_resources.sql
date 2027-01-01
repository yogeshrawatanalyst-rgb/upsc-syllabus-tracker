-- UPSC Syllabus Tracker — Additive Migration: Books & Resources Module
-- Safe & non-destructive: leaves users, sessions, user_progress, topic_tag_overrides,
-- and tag_audit_log completely untouched.

CREATE TABLE IF NOT EXISTS books (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  template_key TEXT,               -- Optional key (e.g. 'laxmikanth-mission-2027') for idempotent seed
  title TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS book_sections (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL,
  code TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'section' CHECK (kind IN ('section', 'checkpoint', 'milestone')),
  checkpoint_text TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL,
  FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS book_items (
  id TEXT PRIMARY KEY,             -- Stable UUID: editing title never breaks mappings/history
  book_id TEXT NOT NULL,
  section_id TEXT,
  parent_item_id TEXT,             -- NULL for chapter; parent chapter ID for subtopic
  item_key TEXT,                   -- Stable slug/key for non-destructive Excel/CSV re-import
  seq_number INTEGER,
  title TEXT NOT NULL,
  exam_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  sort_order INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
  FOREIGN KEY (section_id) REFERENCES book_sections(id) ON DELETE SET NULL,
  FOREIGN KEY (parent_item_id) REFERENCES book_items(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS book_syllabus_mappings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  book_item_id TEXT NOT NULL,
  syllabus_topic_id TEXT NOT NULL,
  coverage_kind TEXT NOT NULL DEFAULT 'full' CHECK (coverage_kind IN ('full', 'partial')),
  match_status TEXT NOT NULL DEFAULT 'suggested' CHECK (match_status IN ('approved', 'suggested', 'ambiguous', 'manual')),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE (book_item_id, syllabus_topic_id),
  FOREIGN KEY (book_item_id) REFERENCES book_items(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS book_item_progress (
  user_id TEXT NOT NULL,
  book_item_id TEXT NOT NULL,
  first_read INTEGER NOT NULL DEFAULT 0 CHECK (first_read IN (0, 1)),
  first_read_at TEXT NOT NULL DEFAULT '',
  rev_1 INTEGER NOT NULL DEFAULT 0 CHECK (rev_1 IN (0, 1)),
  rev_1_at TEXT NOT NULL DEFAULT '',
  rev_2 INTEGER NOT NULL DEFAULT 0 CHECK (rev_2 IN (0, 1)),
  rev_2_at TEXT NOT NULL DEFAULT '',
  rev_3 INTEGER NOT NULL DEFAULT 0 CHECK (rev_3 IN (0, 1)),
  rev_3_at TEXT NOT NULL DEFAULT '',
  pyq_done INTEGER NOT NULL DEFAULT 0 CHECK (pyq_done IN (0, 1)),
  pyq_done_at TEXT NOT NULL DEFAULT '',
  notes_done INTEGER NOT NULL DEFAULT 0 CHECK (notes_done IN (0, 1)),
  confidence TEXT NOT NULL DEFAULT 'medium' CHECK (confidence IN ('low', 'medium', 'high')),
  last_studied_date TEXT NOT NULL DEFAULT '',
  personal_notes TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, book_item_id),
  FOREIGN KEY (book_item_id) REFERENCES book_items(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS study_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('book_item', 'manual_syllabus', 'checkpoint')),
  source_id TEXT NOT NULL,
  action TEXT NOT NULL,
  occurred_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS revision_settings (
  user_id TEXT PRIMARY KEY,
  intervals_json TEXT NOT NULL DEFAULT '[1,7,14,28,56,84]',
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS import_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  filename TEXT NOT NULL,
  added_count INTEGER NOT NULL DEFAULT 0,
  updated_count INTEGER NOT NULL DEFAULT 0,
  preserved_progress_count INTEGER NOT NULL DEFAULT 0,
  imported_at TEXT NOT NULL,
  FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_books_user ON books(user_id);
CREATE INDEX IF NOT EXISTS idx_book_sections_book ON book_sections(book_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_book_items_book ON book_items(book_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_book_items_parent ON book_items(parent_item_id);
CREATE INDEX IF NOT EXISTS idx_book_mappings_user ON book_syllabus_mappings(user_id);
CREATE INDEX IF NOT EXISTS idx_book_mappings_topic ON book_syllabus_mappings(syllabus_topic_id);
CREATE INDEX IF NOT EXISTS idx_book_progress_user ON book_item_progress(user_id);
CREATE INDEX IF NOT EXISTS idx_study_events_user ON study_events(user_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_import_history_book ON import_history(book_id, imported_at DESC);
