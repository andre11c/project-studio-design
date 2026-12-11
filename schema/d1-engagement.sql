-- Additive engagement tables for site views and moderated comments.
-- Safe to run on an existing database: does not drop records, page_cache, media, or auth tables.
-- Do NOT run against Production without explicit permission.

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
