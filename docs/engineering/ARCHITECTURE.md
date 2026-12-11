# Architecture

## Stack

- Public site: static HTML/CSS/JS at repo root (`pages_build_output_dir = "."`).
- Build: `node tools/build.mjs` regenerates public HTML from `content/` + `site.config.json`.
- Runtime: Cloudflare Pages Functions under `functions/`.
- Data: Cloudflare D1 binding `DB` (`schema/d1.sql`, `schema/d1-auth.sql`, additive `schema/d1-engagement.sql`).
- Media (optional): R2 binding `MEDIA`.
- Admin: `/admin/` + `/api/*` with password auth (PBKDF2 ≤ 100000 iterations on hosted Workers) and `__Host-psd_session`.

## Request flow

1. `_middleware.js` — CSRF for mutations (`Origin` + `X-PSD-Request`), session gate for `/admin` and `/api` (except login/logout, `POST /api/views`, public comments, and public admin assets). Optional authorize on public auth routes so admin cookies unlock moderation.
2. `api/[[path]].js` — JSON API for CMS, import, site views, comments, stats.
3. `lib/content.js` — baseline content + D1 `records` overlay + `publicationFrom` / `rebuild` (`externalId` for source dedupe).
4. `lib/html.js` — public HTML fragments including moderated comments shell; `page_cache` served from middleware when present.
5. `lib/sources.js` — multi-source import (VC.ru/OG live; Telegram partial; VK live-with-token).
6. `lib/views.js` / `lib/comments.js` — site-only analytics and moderated guest comments.

## Engagement data (site-only)

- `site_views_daily` — path × UTC day counters.
- `site_view_dedup` / `site_view_budget` — short-lived peppered visitor hashes (no raw IP).
- `comments` / `comment_rate` — pending/approved/rejected + rate windows; public sees approved only.
- Public JSON mutations use `readJsonLimited`.
- Never merge these counters with VC.ru / Telegram / VK external metrics.
- Migration guide: `docs/engineering/D1-ENGAGEMENT-MIGRATION.md`.

## Auth notes

- Hosted Workers reject PBKDF2 above 100000 (`NotSupportedError`).
- Config failures → `auth_config`; runtime failures → `auth_runtime` (+ `stage`).
- Secrets live only in Pages Production env; never in Git.

## Deploy safety

- GitHub `master` → Cloudflare Pages Production.
- Engineering work pushes to `engineering/*` unless Production Deploy is explicitly allowed.
- Do not apply `d1-engagement.sql` to Production without permission.
