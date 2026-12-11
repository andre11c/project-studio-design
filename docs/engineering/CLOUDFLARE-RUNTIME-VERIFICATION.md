# Cloudflare Runtime Verification 1.7

Branch: `engineering/publication-pipeline`  
Date: 2026-12-11  
Scope: **local** Wrangler Pages Functions only. Not Production Verified. No merge/Deploy.

## Previous Wrangler exit ≠ 0 (task 470021)

| Item | Finding |
| --- | --- |
| Apparent exit | `4294967295` (−1 as uint32) |
| Cause | PowerShell treated `npm warn …` on stderr as `NativeCommandError` while piping `npx wrangler … \| Select-Object`; process pipeline aborted after partial help output. Wrangler itself was fine. |
| Evidence now | `npx wrangler@4.173.1 --version` → `4.173.1`, exit 0 |

## Environment

| Tool | Version |
| --- | --- |
| Node.js | v26.13.1 |
| npm / npx | 11.20.0 |
| Wrangler | **4.173.1** (via `npx --yes`, not added to project dependencies) |

## Pages Functions build

```text
npx wrangler@4.173.1 pages functions build ./functions --outfile=<temp>/worker.js
→ Compiled Worker successfully (exit 0)
```

## Local runtime

```text
npx wrangler@4.173.1 pages dev . --persist-to=.wrangler/state --port 8788 --ip 127.0.0.1
```

| Binding | Mode |
| --- | --- |
| `DB` | **local** (persist under `.wrangler/state`, not `--remote`) |
| Secrets | `.dev.vars` (gitignored) — local test password only |

Schemas applied locally: `d1.sql`, `d1-auth.sql`, `d1-engagement.sql` with `--local` (explicitly not remote Production).

## API smoke (`tools/wrangler-runtime-smoke.mjs`)

All checks **ok** against `http://127.0.0.1:8788`:

| Check | Result |
| --- | --- |
| GET `/` | 200 |
| POST `/api/login` (local test password) | 200 + session cookie |
| GET `/api/session` | 200 |
| GET `/api/content` | 200 |
| POST `/api/publications` (empty slug + RU title) | **200** `{ ok, id }` — **not** `unknown_operation` |
| PUT publish | 200 |
| POST `/api/views` | 200 counted |
| GET `/api/stats` | 200 `site_views` |
| POST `/api/comments` | 201 pending |
| GET public comments | pending hidden |
| POST `/api/publications/nope/extra` | 404 `unknown_operation` |

## Comparison: Node handler tests vs Wrangler local

| Area | Node `*-check.mjs` | Wrangler `pages dev` |
| --- | --- | --- |
| `resolveApiRoute` / create publication | Covered (mock params) | **Confirmed** with real Pages routing |
| Auth PBKDF2 + session cookie | Mock D1 | Real local D1 + `.dev.vars` |
| Views / comments / stats | In-memory SQL mock | Local D1 engagement tables |
| Static assets + middleware | Partial | Served by pages dev |
| Production edge / remote D1 | No | **No** |

No functional disagreement found for the exercised paths. Wrangler local adds confidence for **Cloudflare Pages Functions routing**; it still is not Production Verified.

## Limitations

- `__Host-` + `Secure` cookies: smoke used `fetch` and forwarded `Set-Cookie` manually over HTTP; browsers on plain HTTP may not store them.
- No R2 `MEDIA` binding in local run.
- No Telegram/VK live token calls.
- `wrangler.toml` still names the Production D1 id for remote ops — local commands used `--local` / pages dev local mode only.
- Do not commit `.dev.vars` or `.wrangler/`.

## How to re-run

1. Ensure `.dev.vars` exists (gitignored) with local admin secrets.
2. `npx wrangler@4.173.1 d1 execute project-studio-design --local --persist-to=.wrangler/state --file=schema/d1.sql` (+ auth + engagement).
3. Start: `npx wrangler@4.173.1 pages dev . --persist-to=.wrangler/state --port 8788 --ip 127.0.0.1`
4. `node tools/wrangler-runtime-smoke.mjs`
