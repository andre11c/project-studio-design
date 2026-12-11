# Bugs

## Fixed (publication pipeline)

| Severity | Issue | Fix |
|---|---|---|
| HIGH | Edit reset `position` to `Date.now()` | Preserve `input.position` |
| HIGH | Import returned HTTP 200 with `error` | API 400 + transparent import errors |
| HIGH | Corrupt `records.body` crashed `loadState` | Skip invalid JSON |
| MEDIUM | Weak category validation | `^[a-z0-9-]{2,40}$` |
| MEDIUM | No slug suggestion / silent empty OG | `slugFromTitle`, hard error on empty title |
| MEDIUM | No CMS save confirmation | `showSuccess` after save/import |
| MEDIUM | Telegram/VK presented as stubs only | Partial/live adapters + honest readiness labels |
| MEDIUM | No site view counters | `views`/`stats` + engagement schema (local; Production migration pending) |
| MEDIUM | No site comments | Moderated guest comments + CMS queue |

## Fixed (audit 1.2)

| Severity | Issue | Fix |
|---|---|---|
| HIGH | View inflation (UA/path rotation) | Allowlist + budget + dedup without UA |
| MEDIUM | Comment rate TOCTOU / orphan comments | `comment_rate` + publication check + cascade delete |
| MEDIUM | Unbounded public JSON bodies | `readJsonLimited` |
| MEDIUM | Raw IP in durable analytics keys | Peppered hashes only |
| LOW | Auth runtime leaked `stage` | Logs only |
| LOW | Moderate/delete silent no-op | 404 when no rows changed |

## Publication HTTP 400 (investigation 1.3)

| Claim | Status |
|---|---|
| Exact Production HAR / response body for original 400 | **Not recovered** — cannot assert a single Production root cause as proven fact |
| Most probable code-level cause on pre-`565e6ac` builds | Empty `slug` + Cyrillic `title` failed `/^[a-z0-9-]{2,80}$/` before `slugFromTitle` |
| Fixed on engineering branch | Yes — transliteration + regression `tools/publications-api-check.mjs` |
| Production Verified | **No** — Production still needs Deploy + draft smoke |

Other legitimate 400s (still expected): empty title/summary; invalid HTTPS sourceUrl; invalid category; unslugable title.

## Open

| Severity | Issue | Notes |
|---|---|---|
| MEDIUM | R2 not bound → media upload 503 | Expected until R2 configured |
| MEDIUM | Telegram post body not available via Bot API | Documented limit; manual fill remains |
| MEDIUM | Engagement tables absent on Production | Needs explicit D1 migration permission |
| MEDIUM | No CAPTCHA/Turnstile on comments | Rate limit + moderation; monitor after launch |
| LOW | Distributed view inflation still possible | Many IPs can still inflate totals |
| LOW | No site search | Planned |
| INFO | Production still on pre-pipeline commit until merge/Deploy | `origin/master` ≠ engineering branch |
