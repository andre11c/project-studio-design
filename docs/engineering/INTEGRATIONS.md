# Integrations

## VC.ru / Open Graph

- Adapter: `functions/lib/import.js` via `importFromUrl` in `functions/lib/sources.js`.
- Mode: public HTTPS fetch + Open Graph / meta tags.
- Status: **live**.
- Limits: no full-article scrape by default; title/summary/cover/date when present.

## Telegram

- Adapter: `functions/lib/sources.js` → `importTelegram`.
- Status: **manual** until Bot API token is configured in Production Secrets.
- Behavior today: returns `needs_manual` + guidance; does not invent metadata.

## VK

- Adapter: `functions/lib/sources.js` → `importVk`.
- Status: **manual** until VK access token is configured via official API.
- Behavior today: returns `needs_manual` + guidance; does not invent metadata.

## Secrets (future)

Do not commit tokens. When ready:

- Telegram: bot token + allowed public channel policy.
- VK: service token with least privilege.

Production Secrets changes require explicit permission.
