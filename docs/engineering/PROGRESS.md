# Engineering Progress

Updated: 2026-12-11

## Current branch

`engineering/publication-pipeline` (push here; do not push to `master` without explicit Production Deploy permission — `master` triggers Cloudflare Pages production).

## Completed

- Production auth recovery (PBKDF2 capped at 100000 for hosted Workers).
- Publication pipeline stabilization (`565e6ac`).
- Multi-source adapters foundation (`6e7f55c`, `9dd6b50`).
- Continuation 1.1 engagement + adapters:
  - Telegram: URL parse + optional `TELEGRAM_BOT_TOKEN` (`getChat`); post text remains manual (Bot API limit).
  - VK: URL parse + optional `VK_ACCESS_TOKEN` (`wall.getById`) with manual fallback.
  - Honest readiness labels via `GET /api/sources`.
  - Import duplicate hint by `sourceUrl` / `externalId`.
  - Site view analytics (`schema/d1-engagement.sql`, `POST /api/views`, `GET /api/stats`) — site-only, not VC/TG/VK.
  - Moderated guest comments (`POST/GET /api/comments`, admin moderation) — no user registration.
  - CMS tabs: Статистика, Комментарии; sources readiness on Площадки.
  - Tests: `tools/engagement-check.mjs` + extended cms/auth checks.

## In progress

- Production D1 engagement migration (permission required).
- Production Secrets for Telegram/VK (permission required).
- Publication search / richer CMS polish.

## Next

1. Apply `schema/d1-engagement.sql` on Production D1 after explicit permission.
2. Set Pages Secrets `TELEGRAM_BOT_TOKEN`, `VK_ACCESS_TOKEN` after permission (never commit).
3. Add bot to public Telegram channels when token is available.
4. Expand TESTING.md / DEPLOYMENT.md.

## Blocked / needs permission

- Production Deploy / merge to `master`.
- Production Secrets changes.
- Production D1 schema migrations for views/comments.
- Real external social publishing.

## Do not touch

- Untracked local ops notes: `D1-MIGRATION-TROUBLESHOOTING.md`, `PRODUCTION-D1-AUTH-SQL.md`, `PRODUCTION-D1-MIGRATION.md`.
