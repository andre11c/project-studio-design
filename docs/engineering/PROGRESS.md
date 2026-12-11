# Engineering Progress

Updated: 2026-12-11

## Current branch

`engineering/publication-pipeline` (push here; do not push to `master` without explicit Production Deploy permission — `master` triggers Cloudflare Pages production).

## Completed

- Production auth recovery (PBKDF2 capped at 100000 for hosted Workers).
- Publication pipeline stabilization (`565e6ac`).
- Multi-source adapters + engagement features (`6e7f55c` … `6ce72e5`).
- **Audit 1.2 (Production Readiness & Security):**
  - Hardened site views (allowlist, budget, no UA in dedup, no raw IP storage).
  - Hardened comments (publication check, atomic rate window, cascade delete, 404 on missing rows).
  - Limited JSON body size on public/admin mutation endpoints.
  - Stopped leaking auth `stage` to clients.
  - Public comment form mobile styles.
  - `docs/engineering/PRODUCTION-READINESS.md` + `D1-ENGAGEMENT-MIGRATION.md`.
  - Expanded `tools/engagement-check.mjs` and auth/cms coverage.

## In progress

- Production preparation checklist (no Deploy until permitted).

## Next

1. Preview/rehearse `schema/d1-engagement.sql` on non-Production D1.
2. After permission: Production D1 engagement migration + optional Secrets.
3. Optional Turnstile/CAPTCHA if spam rises after launch.
4. Publication search.

## Blocked / needs permission

- Production Deploy / merge to `master`.
- Production Secrets changes.
- Production D1 schema migrations.
- Real external social publishing.

## Do not touch

- Untracked local ops notes: `D1-MIGRATION-TROUBLESHOOTING.md`, `PRODUCTION-D1-AUTH-SQL.md`, `PRODUCTION-D1-MIGRATION.md`.
