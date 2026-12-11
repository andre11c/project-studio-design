# Engineering Progress

Updated: 2026-12-11

## Current branch

`engineering/publication-pipeline` (push here; do not push to `master` without explicit Production Deploy permission).

## Completed

- Auth recovery, publication pipeline, adapters, engagement, security audit 1.2, deploy rehearsal 1.3.
- **API routing diagnosis 1.5:**
  - Production `{ error: "Операция не найдена." }` traced to API catch-all (route not matched), not slug validation.
  - URL-authoritative `resolveApiRoute` + richer `unknown_operation` payload.
  - Docs: `API-ROUTING-DIAGNOSIS.md`; regressions for missing `params.path`.

## Local Cloudflare runtime (1.7)

- Wrangler **4.173.1** `pages functions build` ok; `pages dev` + local D1 smoke ok (`tools/wrangler-runtime-smoke.mjs`).
- Doc: `CLOUDFLARE-RUNTIME-VERIFICATION.md`. Not Production Verified.

## Next (needs permission)

1. Controlled merge `engineering/publication-pipeline` → `master` per `MERGE-PLAN.md`.
2. Production Deploy (may be triggered by master push) + D1 engagement migration.
3. Production smoke (draft create must not return `unknown_operation`).

## Blocked

- merge/`master`, Production Deploy, Production D1, Production Secrets.

## Do not touch

- Untracked local ops notes: `D1-MIGRATION-TROUBLESHOOTING.md`, `PRODUCTION-D1-AUTH-SQL.md`, `PRODUCTION-D1-MIGRATION.md`.
