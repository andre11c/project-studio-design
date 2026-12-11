-- Auth tables for CMS sessions and login rate limits.
-- Safe to run on an existing database: does not drop or alter records, page_cache, or media.

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  admin_label TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  password_version TEXT NOT NULL DEFAULT '1'
);

CREATE INDEX IF NOT EXISTS sessions_expires ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS login_attempts (
  ip TEXT PRIMARY KEY,
  failures INTEGER NOT NULL DEFAULT 0,
  first_failure_at TEXT,
  locked_until TEXT,
  updated_at TEXT NOT NULL
);
