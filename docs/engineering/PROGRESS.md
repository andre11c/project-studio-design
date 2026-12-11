# Engineering Progress

Updated: 2026-12-11

## Current branch

`engineering/publication-pipeline` (push here; do not push to `master` without explicit Production Deploy permission — `master` triggers Cloudflare Pages production).

## Completed

- Production auth recovery (PBKDF2 capped at 100000 for hosted Workers).
- Publication pipeline stabilization (`565e6ac`):
  - preserve `position` on edit
  - import HTTP 400 on failure
  - harden `overlay` JSON parsing
  - transliterated `slugFromTitle`
  - CMS success/error feedback for save/import
  - `tools/publication-check.mjs`
- Multi-source adapters (`6e7f55c`):
  - `functions/lib/sources.js` + `GET /api/sources`
  - Telegram/VK safe manual stubs (no fake metadata)
  - CMS feedback for unpublish/delete
  - docs under `docs/engineering/`

## In progress

- Publication platform expansion (search, analytics design, richer CMS).

## Next

1. Local schema draft for site view counters (no Production migration yet).
2. Read-only publication search API + CMS/public UI.
3. Comment moderation foundation (spam-safe, no public open posting without limits).
4. Expand TESTING.md / DEPLOYMENT.md.

## Blocked / needs permission

- Production Deploy / merge to `master`.
- Production Secrets changes.
- Production D1 schema migrations for views/comments.
- External API tokens (Telegram Bot, VK).

## Do not touch

- Untracked local ops notes: `D1-MIGRATION-TROUBLESHOOTING.md`, `PRODUCTION-D1-AUTH-SQL.md`, `PRODUCTION-D1-MIGRATION.md`.
