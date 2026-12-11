# Integrations

## Readiness scale

| Level | Meaning |
| --- | --- |
| Реальный импорт | Adapter returns usable title/summary/date/media without inventing data |
| Частичный импорт | IDs/URL parsed; text/media incomplete without secrets or due to API limits |
| Ручной импорт | Operator fills CMS fields; adapter only guides |
| Заготовка | Scaffold only |
| Не реализовано | No adapter |

## VC.ru / Open Graph

- Adapter: `functions/lib/import.js` via `importFromUrl` in `functions/lib/sources.js`.
- Mode: public HTTPS fetch + Open Graph / meta tags.
- Status: **Реальный импорт** (`readiness: live`).
- Limits: no full-article scrape by default; title/summary/cover/date when present.

## Telegram

- Adapter: `functions/lib/sources.js` → `importTelegram` / `parseTelegramUrl`.
- Status: **Частичный импорт** (never claimed as full live post import).
- Always: public URL, channel username or `-100…` chat id, message id, `externalId`, duplicate hint.
- With `TELEGRAM_BOT_TOKEN` (Pages Secret): Bot API `getChat` for channel title/description.
- Without token: URL parse + manual CMS fill (`needs_manual`).
- Bot API limit: ordinary bots cannot read arbitrary historical channel posts; do not scrape `t.me/s/` or use user sessions.
- Remaining ops: create bot via @BotFather, add bot to channel, set Production Secret `TELEGRAM_BOT_TOKEN` (permission required).

## VK

- Adapter: `functions/lib/sources.js` → `importVk` / `parseVkUrl`.
- Status: **Реальный импорт** when `VK_ACCESS_TOKEN` is set; otherwise **частичный** (owner/post id + manual).
- Official method: `wall.getById` (API v5.199) — text, date, photo attachments.
- Token: service/community token with least privilege; store only as Pages Secret `VK_ACCESS_TOKEN`. Never ask for user password.
- Fallback: if token missing or API error → `needs_manual` with parsed ids.

## Site views (internal)

- Tables: `site_views_daily`, `site_view_dedup`, `site_view_budget` in `schema/d1-engagement.sql`.
- API: `POST /api/views` (public, CSRF marker + body size limit), `GET /api/stats` (admin).
- Dedup: peppered hash(path|day|visitor); **no raw IP storage**; no client UA in key.
- Path allowlist matching public site map; daily per-visitor counted budget; bot UA filter.
- Explicitly **not** merged with VC.ru / Telegram / VK external view counts.
- Apply guide: `docs/engineering/D1-ENGAGEMENT-MIGRATION.md`.

## Comments (site)

- Tables: `comments`, `comment_rate` in `schema/d1-engagement.sql`.
- Public: list approved by `publicationId`; create as `pending` only for published publications.
- Controls: honeypot (insufficient alone), atomic rate window, URL/spam heuristics, CSRF, body size limit, XSS-safe render.
- Admin: pending queue, approve/reject/delete (404 if missing); cascade delete when publication removed.
- Registration: **not required** — moderation + rate limits for current volume; CAPTCHA optional later.
- External platform comments: only if official API access exists later; not implemented as scrapers.

## Secrets (do not commit)

| Secret | Purpose |
| --- | --- |
| `TELEGRAM_BOT_TOKEN` | Optional Telegram Bot API enrichment |
| `VK_ACCESS_TOKEN` | Optional VK `wall.getById` |

Production Secrets changes require explicit permission.
