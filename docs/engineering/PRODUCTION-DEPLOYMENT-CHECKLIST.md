# Production Deployment Checklist

Status: **READY FOR PRODUCTION PREPARATION** material — execute Deploy only after explicit permission.

Do **not** paste real tokens, password hashes, or salts into Git or this file.

## 0. Preconditions

- [ ] Engineering branch reviewed: `engineering/publication-pipeline`
- [ ] Audit docs read: `PRODUCTION-READINESS.md`, this checklist, `D1-ENGAGEMENT-MIGRATION.md`
- [ ] Explicit written permission for: merge/`master` push, Production Deploy, Production D1 SQL, Production Secrets changes
- [ ] Rollback owner and maintenance window agreed

## 1. Cloudflare Bindings (Pages project)

| Binding | Type | Required | Notes |
| --- | --- | --- | --- |
| `DB` | D1 | **Yes** | Name in `wrangler.toml`: `project-studio-design`. Confirm Production Pages project uses the intended database id. |
| `MEDIA` | R2 | Optional | Media upload returns 503 if absent |

Document actual Production database id in your private ops notes (not in Git if sensitive). Repo `wrangler.toml` currently references id `ccac9f63-f5cf-4055-98d4-652fc6568e07` — verify before Deploy that this is the intended Production DB.

## 2. Required Production Secrets

| Secret | Required | Purpose |
| --- | --- | --- |
| `ADMIN_PASSWORD_SALT` | **Yes** | PBKDF2 salt (base64) |
| `ADMIN_PASSWORD_HASH` | **Yes** | PBKDF2 hash (base64) |
| `ADMIN_PASSWORD_ITERATIONS` | **Yes** | ≤ 100000 on hosted Workers |
| `ADMIN_PASSWORD_VERSION` | Recommended | Session invalidation on password rotate |
| `ADMIN_LABEL` | Optional | Display label in CMS |

## 3. Optional Production Secrets

| Secret | Required | Purpose |
| --- | --- | --- |
| `VIEW_DEDUP_PEPPER` | Optional | View visitor hashing (falls back to password salt) |
| `COMMENT_RATE_PEPPER` | Optional | Comment rate hashing (falls back to password salt) |
| `TELEGRAM_BOT_TOKEN` | Optional | Channel `getChat` enrichment only |
| `VK_ACCESS_TOKEN` | Optional | `wall.getById` live import |

### Integrations without Telegram/VK tokens

Safe to launch Production **without** Telegram/VK tokens:

- VC.ru / Open Graph import (live)
- Manual Telegram/VK URL parse + CMS fill (`needs_manual`)
- Site views / comments / CMS publications (after engagement migration)

## 4. Migrations (order)

1. Confirm core schema already present (`schema/d1.sql`, auth schemas).
2. Snapshot / export Production D1.
3. Rehearse `schema/d1-engagement.sql` on preview/local (`node tools/d1-engagement-rehearsal.mjs` locally; Cloudflare preview DB if available).
4. Apply engagement SQL to Production **only with permission** — see `D1-ENGAGEMENT-MIGRATION.md`.
5. Post-check tables: `site_views_daily`, `site_view_dedup`, `site_view_budget`, `comments`, `comment_rate`.

## 5. Deploy order (when permitted)

1. Ensure Secrets already set for the deployment that will run (do not assume Retry alone rebinds new secrets — follow current Cloudflare practice).
2. Merge/push to `master` **only with permission** (Pages Production build).
3. Wait for successful Pages deployment.
4. Apply D1 engagement migration if not already applied (prefer migrate-before or immediately-after Deploy; do not leave live UI calling missing tables longer than necessary).
5. Run Production smoke (section 6) with permission.
6. Only then mark items Production Verified in readiness docs.

## 6. Production smoke-test (permission required)

Do **not** publish real content or spam Production without agreement.

### 6.1 Auth

- [ ] `GET /admin/` loads login UI
- [ ] Wrong password → controlled error (no stack/stage leak)
- [ ] Correct password → session cookie `__Host-psd_session`
- [ ] `GET /api/session` returns admin label
- [ ] Logout clears session

### 6.2 Publication (preferred: draft only)

- [ ] Create **draft** with Russian title and empty slug → expect **200**, not 400
- [ ] Edit draft title → position preserved
- [ ] Publish only if agreed; otherwise leave draft / delete draft
- [ ] If publish agreed: public `/publications/<slug>/` renders; then unpublish or delete as agreed

### 6.3 Public page

- [ ] Home and publications index load
- [ ] No admin chrome on public pages

### 6.4 Comments (needs engagement tables)

- [ ] POST comment on published article → pending
- [ ] Public list hides pending
- [ ] Admin approve → visible
- [ ] Delete test comment

### 6.5 Analytics (needs engagement tables)

- [ ] Open a public page → `POST /api/views` counted once
- [ ] Reload → duplicate / not double-count for same visitor/path/day
- [ ] Admin `GET /api/stats` shows site_views only (not VC/TG/VK)

### Stop conditions

If smoke requires unexpected Production D1 schema changes, destructive deletes, or Secret rotation — **stop** and document required actions before continuing.

## 7. Rollback procedure

1. Pages: redeploy previous known-good Production deployment (Cloudflare dashboard).
2. D1: restore from pre-migration export if engagement migration caused issues (preferred). Optional drop of engagement tables only if approved (`D1-ENGAGEMENT-MIGRATION.md`) — does not restore deleted CMS records.
3. Secrets: revert only with permission; never commit secret values.
4. Verify login + public site after rollback.

## 8. Residual risks (do not claim absolute safety)

- View counts can still be inflated by many distinct IPs.
- Comments lack CAPTCHA/Turnstile; rely on rate limit + moderation.
- Telegram post body remains unavailable via Bot API.
- Local/node sqlite rehearsal ≠ Cloudflare D1 concurrency proof.
