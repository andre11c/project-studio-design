# Merge Plan — engineering/publication-pipeline → master

**Status:** READY FOR CONTROLLED MERGE (review + explicit permission required)  
**Prepared:** 2026-12-11  
**This document does not authorize merge or Production Deploy.**

## 1. Source refs

| Ref | Commit | Notes |
| --- | --- | --- |
| `origin/master` | `643d015` | Production Git tip (PBKDF2 cap). Pages Production tracks this unless dashboard override. |
| Local `master` | `565e6ac` | **Ahead of origin by 1** (publication pipeline fix) — not pushed to `origin/master`. |
| `origin/engineering/publication-pipeline` | `089d28a` | Includes `565e6ac` … routing fix + merge plan. |
| Merge-base (`origin/master`…engineering) | `643d015` | Fast-forward / linear history onto origin/master. |

### Ahead / behind (`origin/master`…`origin/engineering/publication-pipeline`)

- Engineering **ahead 9**, behind **0**.
- Commits to bring into master:

1. `565e6ac` — stabilize CMS publication pipeline  
2. `6e7f55c` — multi-source import adapters + CMS feedback  
3. `9dd6b50` — engineering docs after sources  
4. `6ce72e5` — Telegram/VK adapters, site views, comments  
5. `6c2d3d9` — harden engagement APIs (audit 1.2)  
6. `269927d` — deploy rehearsal + publication create contract  
7. `aef0d60` — URL-based `resolveApiRoute` (unknown_operation fix)  
8. `4eda6c0` — merge plan documentation  
9. `089d28a` — merge plan tip SHA sync

## 2. Change summary (32 files, +2946 / −49)

### Runtime / API

- `functions/api/[[path]].js` — publications hardening, engagement endpoints, `readJsonLimited`, **`resolveApiRoute`**
- `functions/lib/api-route.js` — **new** URL-authoritative `/api` segment parsing
- `functions/lib/content.js` — `slugFromTitle`, `publicationFrom`, `externalId`, position preserve
- `functions/lib/sources.js` — VC.ru/OG + Telegram/VK adapters
- `functions/lib/views.js`, `comments.js`, `guards.js`, `import.js`, `html.js`, `access.js`
- `functions/_middleware.js` — public views/comments + optional admin session

### CMS / public UI

- `admin/admin.js`, `admin/index.html`, `admin/admin.css` — sources readiness, stats, comments, save feedback
- `js/site.js` — view beacon + public comments
- `css/site.css` — public comment form (mobile)

### Data

- `schema/d1-engagement.sql` — **new additive** tables (idempotent)

### Docs / tests

- `docs/engineering/*` — readiness, checklist, smoke, routing diagnosis, this merge plan
- `tools/*-check.mjs`, `d1-engagement-rehearsal.mjs`, `publications-api-check.mjs`

### Not in Git (leave untracked)

- `D1-MIGRATION-TROUBLESHOOTING.md`, `PRODUCTION-D1-AUTH-SQL.md`, `PRODUCTION-D1-MIGRATION.md`

## 3. Conflicts

`git merge-tree` simulation: **no content conflicts** between `origin/master` and engineering tip.

**Operational caveat:** local `master` already contains `565e6ac` while `origin/master` does not. Merging engineering into `origin/master` is still clean; do **not** force-push. Prefer merging/pushing the engineering tip (or FF) with permission.

## 4. `resolveApiRoute` (aef0d60) — merge-critical

- Problem: Production `POST /api/publications` returned `{ error: "Операция не найдена." }` (catch-all) when route segments from `params.path` did not match create.
- Fix: parse `/api/...` from **request URL**; catch-all returns `code: "unknown_operation"` + method/path/resource.
- Regression: `tools/publications-api-check.mjs` (missing/empty `params.path`).
- **Must ship with the merge** for the Production publication create symptom.

## 5. SQL migrations — order

| Order | File | On origin/master? | Engineering? | Idempotent? |
| --- | --- | --- | --- | --- |
| 1 | `schema/d1.sql` | Yes (expected already applied) | Yes | IF NOT EXISTS |
| 2 | `schema/d1-auth.sql` / `d1-auth-0.2.sql` | Yes (auth recovery) | Yes | Additive / versioned |
| 3 | `schema/d1-engagement.sql` | **No** | **Yes (new)** | CREATE IF NOT EXISTS |

### Apply rules

1. Do **not** re-apply destructive SQL.
2. Engagement migration is additive: no DROP of `records` / auth / media.
3. Rehearse with `node tools/d1-engagement-rehearsal.mjs` (local) and preview D1 before Production.
4. Guide: `docs/engineering/D1-ENGAGEMENT-MIGRATION.md`.
5. App cascade: deleting a publication deletes its comments in API code (no FK required).

### Data loss risk

- Applying engagement SQL: **low** (additive).
- Rollback of engagement: drop engagement tables only if approved — loses views/comments counters, not CMS records.
- Merging code without engagement SQL: views/comments return 503 until migration — CMS publications still work.

## 6. Production configuration checklist

| Binding / Secret | Required | Purpose | Verification status |
| --- | --- | --- | --- |
| `DB` (D1) | Yes | CMS, auth, engagement | Declared in `wrangler.toml` (`project-studio-design` / id present). Confirm Pages Production binding matches. **Values not read.** |
| `MEDIA` (R2) | Optional | Cover uploads | Not in `wrangler.toml`; dashboard-only if used. Missing → media 503. |
| `ADMIN_PASSWORD_SALT` | Yes | PBKDF2 | Must exist in Pages Secrets. **Not read.** |
| `ADMIN_PASSWORD_HASH` | Yes | PBKDF2 | Must exist. **Not read.** |
| `ADMIN_PASSWORD_ITERATIONS` | Yes | ≤100000 | Must exist. **Not read.** |
| `ADMIN_PASSWORD_VERSION` | Recommended | Session invalidate | Optional. |
| `ADMIN_LABEL` | Optional | CMS label | Optional. |
| `VIEW_DEDUP_PEPPER` | Optional | View hashing | Falls back to salt. |
| `COMMENT_RATE_PEPPER` | Optional | Comment rate hashing | Falls back to salt. |
| `TELEGRAM_BOT_TOKEN` | Optional | Telegram `getChat` | Without: partial URL import. |
| `VK_ACCESS_TOKEN` | Optional | VK `wall.getById` | Without: partial URL import. |

**Launch without Telegram/VK tokens is supported** (VC.ru/OG + manual TG/VK + CMS). Engagement needs D1 migration for views/comments UI.

## 7. Pre-merge / pre-Deploy checks (completed locally)

| Check | Result |
| --- | --- |
| auth-check | ok |
| cms-check | ok |
| publication-check | ok |
| publications-api-check | ok |
| engagement-check | ok |
| d1-engagement-rehearsal | ok |
| check (HTML) | ok |
| build.mjs | ok (13 pages) |
| Secrets in Git | No real Production secrets committed (test placeholders only) |
| Wrangler local Pages Functions (1.7) | `pages functions build` + `pages dev` smoke ok — see `CLOUDFLARE-RUNTIME-VERIFICATION.md`. Still **not** Production Verified. |

## 8. Controlled merge order (when permitted)

1. Confirm working trees clean on the machine performing merge (exclude intentional untracked ops notes).
2. `git fetch origin`
3. Ensure engineering tip is `089d28a` (or newer agreed SHA) on `origin/engineering/publication-pipeline`.
4. Create PR or local merge:  
   `origin/engineering/publication-pipeline` → `master`  
   Prefer GitHub PR for review; **no force-push**.
5. Resolve any unexpected conflicts (none expected).
6. Push `master` **only with Deploy permission** (triggers Cloudflare Pages Production if connected to master).
7. **Immediately or just before** first use of views/comments: apply `schema/d1-engagement.sql` to Production D1 with permission + snapshot.
8. Run Production smoke (`PRODUCTION-SMOKE.md`): login → draft create (must not return `unknown_operation`) → optional engagement checks.
9. Only then mark Production Verified items in readiness docs.

## 9. Rollback plan

1. **Pages:** redeploy previous Production deployment from Cloudflare dashboard (pre-merge commit `643d015` or last known good).
2. **Git:** revert merge commit on `master` with a normal revert (no force-push to rewrite history unless explicitly ordered).
3. **D1:** if engagement migration caused issues, restore from pre-migration export; or drop engagement tables only if approved (`D1-ENGAGEMENT-MIGRATION.md`). Core `records`/auth untouched by engagement DROP.
4. Re-verify `/admin` login and public site.

## 10. Production smoke-test (post-Deploy, permission-gated)

1. Login `/admin/`
2. Create **draft** publication, Russian title, empty slug → expect **200**, not `Операция не найдена.` / `unknown_operation`
3. Delete draft (or leave unpublished)
4. If engagement migrated: one view + one pending comment cycle on an agreed published page
5. Confirm VC.ru import still works; Telegram/VK without tokens still return `needs_manual`

## 11. Residual risks

- Merge to `master` **triggers Production Deploy** if GitHub integration is live — treat merge permission as Deploy permission.
- Engagement tables may be absent until SQL applied → 503 on views/comments only.
- View inflation by many IPs; comments without CAPTCHA.
- Telegram post body still unavailable via Bot API.
- Local tests ≠ Cloudflare D1 concurrency proof.
- Local `master` ahead of `origin/master` by `565e6ac` — coordinate so origin receives a single coherent history via engineering tip.

## 12. Decision

**READY FOR CONTROLLED MERGE** after human review of this plan and explicit permission.  
**Do not merge** from this audit alone.
