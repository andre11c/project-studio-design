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

## Open

| Severity | Issue | Notes |
|---|---|---|
| MEDIUM | R2 not bound → media upload 503 | Expected until R2 configured |
| MEDIUM | Telegram post body not available via Bot API | Documented limit; manual fill remains |
| MEDIUM | Engagement tables absent on Production | Needs explicit D1 migration permission |
| LOW | No site search | Planned |
| INFO | Production still on pre-pipeline commit until merge/Deploy | `origin/master` ≠ engineering branch |
