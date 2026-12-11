# Architecture

## Stack

- Public site: static HTML/CSS/JS at repo root (`pages_build_output_dir = "."`).
- Build: `node tools/build.mjs` regenerates public HTML from `content/` + `site.config.json`.
- Runtime: Cloudflare Pages Functions under `functions/`.
- Data: Cloudflare D1 binding `DB` (`schema/d1.sql`, `schema/d1-auth.sql`).
- Media (optional): R2 binding `MEDIA`.
- Admin: `/admin/` + `/api/*` with password auth (PBKDF2 ≤ 100000 iterations on hosted Workers) and `__Host-psd_session`.

## Request flow

1. `_middleware.js` — CSRF for mutations (`Origin` + `X-PSD-Request`), session gate for `/admin` and `/api` (except login/logout and public admin assets).
2. `api/[[path]].js` — JSON API for CMS and import.
3. `lib/content.js` — baseline content + D1 `records` overlay + `publicationFrom` / `rebuild`.
4. `lib/html.js` — public HTML fragments; `page_cache` served from middleware when present.
5. `lib/import.js` — HTTPS metadata import (VC.ru / Open Graph).

## Auth notes

- Hosted Workers reject PBKDF2 above 100000 (`NotSupportedError`).
- Config failures → `auth_config`; runtime failures → `auth_runtime` (+ `stage`).
- Secrets live only in Pages Production env; never in Git.

## Deploy safety

- GitHub `master` → Cloudflare Pages Production.
- Engineering work pushes to `engineering/*` unless Production Deploy is explicitly allowed.
