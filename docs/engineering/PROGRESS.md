# Engineering Progress

Updated: 2026-12-11

## Current branch

`engineering/publication-pipeline` (push here; do not push to `master` without explicit Production Deploy permission).

## Completed

- Auth recovery, publication pipeline, adapters, engagement, security audit 1.2.
- **Deployment rehearsal 1.3:**
  - Investigated `POST /api/publications` 400 contract vs CMS payload.
  - Hardened `publicationFrom` (whitespace sourceUrl, clearer 400 catalog).
  - PUT preserves position when client omits it.
  - Regression: `tools/publications-api-check.mjs` (empty slug + Russian title).
  - Isolated D1 rehearsal: `tools/d1-engagement-rehearsal.mjs` (node:sqlite, not Production).
  - View path canonicalization so trailing-slash variants still count for real visitors.
  - `docs/engineering/PRODUCTION-DEPLOYMENT-CHECKLIST.md`
  - `docs/engineering/PRODUCTION-SMOKE.md`

## Next (needs permission)

1. Controlled Production Deploy sequence from checklist.
2. Production D1 engagement migration.
3. Production smoke (draft-only preferred).

## Blocked

- merge/`master`, Production Deploy, Production D1, Production Secrets.

## Do not touch

- Untracked local ops notes: `D1-MIGRATION-TROUBLESHOOTING.md`, `PRODUCTION-D1-AUTH-SQL.md`, `PRODUCTION-D1-MIGRATION.md`.
