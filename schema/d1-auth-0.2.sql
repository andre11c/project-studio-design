-- Additive auth update for CMS Authentication 0.2.
-- Does not drop tables and does not touch records, page_cache, or media.
-- If password_version already exists, skip the ALTER statement.

ALTER TABLE sessions ADD COLUMN password_version TEXT NOT NULL DEFAULT '1';
