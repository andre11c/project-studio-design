# Bugs

## Fixed (publication pipeline)

| Severity | Issue | Fix |
|---|---|---|
| HIGH | Edit reset `position` to `Date.now()` | Preserve `input.position` |
| HIGH | Import returned HTTP 200 with `error` | API 400 + stricter import errors |
| HIGH | Corrupt `records.body` crashed `loadState` | Skip invalid JSON |
| MEDIUM | Weak category validation | `^[a-z0-9-]{2,40}$` |
| MEDIUM | No slug suggestion / silent empty OG | `slugFromTitle`, hard error on empty title |
| MEDIUM | No CMS save confirmation | `showSuccess` after save/import |

## Open

| Severity | Issue | Notes |
|---|---|---|
| MEDIUM | R2 not bound → media upload 503 | Expected until R2 configured |
| MEDIUM | No Telegram/VK importers yet | Adapter stubs next |
| LOW | No site search | Planned after adapters |
| LOW | No publication view counters | Needs schema + Deploy permission |
| INFO | Production still on pre-pipeline commit until merge/Deploy | `origin/master` ≠ engineering branch |
