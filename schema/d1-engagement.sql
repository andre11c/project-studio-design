-- Additive engagement tables for site views and moderated comments.
-- Safe to run on an existing database: does not drop records, page_cache, media, or auth tables.
-- Idempotent: CREATE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS.
-- Do NOT run against Production without explicit permission.
-- See docs/engineering/PRODUCTION-READINESS.md for apply/rollback checklist.

CREATE TABLE IF NOT EXISTS site_views_daily (
  path TEXT NOT NULL,
  day TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (path, day)
);

CREATE TABLE IF NOT EXISTS site_view_dedup (
  dedup_key TEXT PRIMARY KEY,
  path TEXT NOT NULL,
  day TEXT NOT NULL,
  seen_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS site_view_dedup_day ON site_view_dedup (day);

-- Per-visitor daily budget (hashed identifier, not raw IP). Caps inflation.
CREATE TABLE IF NOT EXISTS site_view_budget (
  visitor_hash TEXT NOT NULL,
  day TEXT NOT NULL,
  counted INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (visitor_hash, day)
);

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  publication_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  ip_hash TEXT,
  parent_id TEXT
);

CREATE INDEX IF NOT EXISTS comments_publication_status ON comments (publication_id, status, created_at);
CREATE INDEX IF NOT EXISTS comments_status_created ON comments (status, created_at);
CREATE INDEX IF NOT EXISTS comments_ip_created ON comments (ip_hash, created_at);

-- Atomic-ish rate windows for comment spam control (hashed visitor, not raw IP).
CREATE TABLE IF NOT EXISTS comment_rate (
  visitor_hash TEXT NOT NULL,
  window_start TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (visitor_hash, window_start)
);
