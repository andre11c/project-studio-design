# Engineering Progress

Updated: 2026-12-11

## Current branch

`engineering/publication-pipeline` (push here; do not push to `master` without explicit Production Deploy permission — `master` triggers Cloudflare Pages production).

## Completed

- Production auth recovery (PBKDF2 capped at 100000 for hosted Workers).
- Publication pipeline stabilization:
  - preserve `position` on edit
  - import HTTP 400 on failure
  - harden `overlay` JSON parsing
  - transliterated `slugFromTitle`
  - CMS success/error feedback for save/import
  - `tools/publication-check.mjs`

## In progress

- Multi-source publication adapters (VC.ru live; Telegram/VK stubs + docs).
- CMS operator feedback for unpublish/delete.
- Engineering documentation set.

## Next

1. Shared import adapter interface + Telegram/VK safe stubs (no fake data, no tokens required to boot).
2. Expand CMS flash messages for unpublish/delete.
3. Publication view model notes for site views vs external stats (design only until schema migration approved).
4. Search foundation (read-only D1/content search) after adapters land.

## Blocked / needs permission

- Production Deploy / merge to `master`.
- Production Secrets changes.
- Production D1 schema migrations for views/comments.
- External API tokens (Telegram Bot, VK).

## Do not touch

- Untracked local ops notes: `D1-MIGRATION-TROUBLESHOOTING.md`, `PRODUCTION-D1-AUTH-SQL.md`, `PRODUCTION-D1-MIGRATION.md`.
