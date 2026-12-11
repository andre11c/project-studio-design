# API Routing Diagnosis 1.5

## Production symptom

```
POST https://project-studio-design.pages.dev/api/publications
→ JSON { "error": "Операция не найдена." }
```

Reported status: HTTP 400. In repository code this message is returned with **HTTP 404** (catch-all). If the Network tab showed 400, verify the status on the next attempt; the **message text** uniquely identifies the catch-all, not `publicationFrom` validation.

## Source of the message

| Item | Value |
| --- | --- |
| File | `functions/api/[[path]].js` |
| Branch | final `return` after all resource handlers |
| Meaning | Function ran, auth/CSRF passed, **no** method/resource/id/action branch matched |
| Not caused by | slug/title/summary validation (those return different Russian strings + HTTP 400) |

## Frontend contract (from `admin/admin.js`)

Create (no `draft.id`):

- `POST /api/publications`
- JSON body: title, summary, slug, category, date, author, source*, coverKey, status (`draft`\|`published`), blocks
- **No** `operation` / `action` / `type` field in the body

Edit:

- `PUT /api/publications/:id`

Publish/unpublish: same PUT with `status`.

Preview: `POST /api/publications/preview/preview`

Backend selects the operation from **HTTP method + URL path**, not from a body `operation` field.

## Why create can hit the catch-all

Create matches only:

`POST && resource === "publications" && !id`

If Cloudflare `context.params.path` is missing/empty/unexpected while the URL is `/api/publications`, older code using only `params.path` yields `resource !== "publications"` (or a truthy `id`) and falls through to «Операция не найдена.»

## Version facts

| Ref | Commit | Publications create route |
| --- | --- | --- |
| `origin/master` (Production Git tip) | `643d015` | Present since initial release |
| `engineering/publication-pipeline` | `269927d`+ | Present + routing hardened |

Frontend and backend on the same deploy both use method+path routing (no body `operation`). A pure “frontend sends operation, backend expects another name” mismatch is **not** what the code shows.

A deploy/routing resolution issue **is** consistent with the Production message.

## Fix (engineering branch)

- `functions/lib/api-route.js` — resolve segments from the request URL under `/api/` (authoritative).
- Catch-all returns `code: "unknown_operation"` plus method/path/resource/id/action (no secrets).
- Regression in `tools/publications-api-check.mjs` for missing/empty `params.path`.

## Production remediation

Deploy the engineering branch (with permission). Do not patch Production in the Dashboard. After Deploy, draft-create smoke should return 200, not `unknown_operation`.
