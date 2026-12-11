# Production Readiness & Security Audit 1.2

Branch: `engineering/publication-pipeline`  
Audit base: commits since `643d015` through audit fixes after `6ce72e5`  
Date: 2026-12-11

## Verdict

**Not ready for Production Deploy yet.**

Ready for **Production preparation** (preview D1 migration rehearsal, secrets planning, merge checklist) after this audit’s hardening lands on the engineering branch. Blocking items remain: Production D1 engagement migration permission, Telegram/VK secrets (optional), merge/`master` Deploy permission, and Production verification of auth + engagement on the live binding.

## Architecture (current)

- Cloudflare Pages static site + Functions (`functions/`).
- Admin CMS at `/admin/` with PBKDF2 password auth (`ADMIN_PASSWORD_*`, session cookie `__Host-psd_session`).
- D1: content `records` / `page_cache` / `media` + auth tables + additive engagement schema.
- Import adapters: VC.ru/Open Graph (live), Telegram (partial), VK (live-with-token).
- Site analytics and comments are **internal only** — not mixed with VC.ru/Telegram/VK metrics.

## Status legend

| Status | Meaning |
| --- | --- |
| Implemented | Code present on engineering branch |
| Locally Tested | Covered by `tools/*-check.mjs` |
| Integration Tested | Exercised against real external API or preview binding |
| Production Verified | Confirmed on Production after Deploy |
| Not Configured | Requires Secrets / D1 / R2 / permission |

## Component matrix

| Component | Status |
| --- | --- |
| Auth (PBKDF2 ≤100k, sessions, lockout) | Implemented · Locally Tested · **Not** Production Verified for post-pipeline commits |
| CMS publications CRUD + rebuild | Implemented · Locally Tested |
| CSRF (`Origin` + `X-PSD-Request`) | Implemented · Locally Tested |
| VC.ru / Open Graph import | Implemented · Locally Tested · Integration Tested (ad-hoc earlier) · **Not** Production Verified |
| Telegram import | Implemented (partial) · Locally Tested · Not Configured (bot token) |
| VK import | Implemented (token-gated) · Locally Tested · Not Configured (token) |
| Site views | Implemented · Locally Tested · Not Configured (Production D1 engagement tables) |
| Comments + moderation | Implemented · Locally Tested · Not Configured (Production D1) |
| R2 media | Implemented · Not Configured if binding absent |
| Engagement D1 migration | Implemented (schema + guide) · Not Configured on Production |

## Defects found (audit 1.2)

| Sev | Defect | Fix |
| --- | --- | --- |
| HIGH | View inflation via UA/path rotation on public `POST /api/views` | Dedup without UA; path allowlist; per-visitor daily budget; `INSERT OR IGNORE` |
| MEDIUM | Comment rate limit TOCTOU (COUNT then INSERT) | `comment_rate` atomic increment window |
| MEDIUM | Comments for non-existent publications / orphans on delete | Require published `records` row; cascade delete on publication delete |
| MEDIUM | Raw IP used in durable identifiers without minimization | Peppered hashes; no raw IP columns; daily visitor hash for views |
| MEDIUM | Unbounded JSON on public POST | `readJsonLimited` for views/comments/import/moderation |
| MEDIUM | Public comment form unstyled on mobile (used admin-only classes) | Public `[data-comments]` styles in `site.css` |
| LOW | Concurrent view dedup returned 503 | `INSERT OR IGNORE` → duplicate reason |
| LOW | Login `auth_runtime` leaked `stage` to clients | Stage only in server logs |
| LOW | Moderate/delete success without row changes | Return 404 when `meta.changes === 0` |
| LOW | Missing CF-Connecting-IP shared `unknown` rate bucket | Reject comment create without IP |

## Remaining risks (accepted / open)

1. **Analytics can still be gamed** with many distinct IPs or distributed clients — mitigated, not eliminated.
2. **Honeypot alone is insufficient** — rate table + validation + moderation required; still no CAPTCHA/Turnstile.
3. **Telegram post body** cannot be fetched via Bot API for arbitrary posts — remains partial by design.
4. **Production engagement tables** absent until migration permission.
5. **Preview path** does not run full Cloudflare concurrency proof (noted in publication-check).
6. **No automated CI** gate documented in this audit pass.
7. Untracked local ops markdown (`PRODUCTION-D1-*.md`, `D1-MIGRATION-TROUBLESHOOTING.md`) left out of Git on purpose.

## Test results (this audit)

| Suite | Result |
| --- | --- |
| `node tools/engagement-check.mjs` | ok |
| `node tools/cms-check.mjs` | ok |
| `node tools/auth-check.mjs` | ok |
| `node tools/publication-check.mjs` | ok |
| `node tools/check.mjs` | ok |

## Integration honesty

| Source | Claim |
| --- | --- |
| VC.ru | Real Open Graph import when metadata present |
| Telegram | URL parse always; optional `getChat` with token; **post text not obtained** → partial + manual |
| VK | Real `wall.getById` with token; partial URL parse without token |

## Analytics honesty

- Metric name: `site_views`.
- Separate from external platform view counts.
- Dedup + bot filter + path allowlist + daily budget.
- Raw IP not stored.

## Comments honesty

- Lifecycle: create → `pending` → approve/reject → public list → delete.
- Public list is approved-only.
- No user registration (justified by moderation + rate limits for current scale).

## D1

- Core: `schema/d1.sql`, `schema/d1-auth*.sql`.
- Engagement: `schema/d1-engagement.sql` + apply guide `docs/engineering/D1-ENGAGEMENT-MIGRATION.md`.
- Production SQL **not executed** in this audit.

## Future Production sequence (when permitted)

1. Merge engineering → `master` only with explicit Deploy permission.
2. Apply engagement SQL on Production D1 using the migration guide (snapshot first).
3. Optionally set `VIEW_DEDUP_PEPPER`, `COMMENT_RATE_PEPPER`, `TELEGRAM_BOT_TOKEN`, `VK_ACCESS_TOKEN`.
4. Smoke auth login, import, views, comments moderation on Production.
5. Only then mark items **Production Verified**.

## Docs synced

- `PROGRESS.md`, `ARCHITECTURE.md`, `INTEGRATIONS.md`, `BUGS.md`, this file, `D1-ENGAGEMENT-MIGRATION.md`.
