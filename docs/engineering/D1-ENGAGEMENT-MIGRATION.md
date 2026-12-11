# D1 Engagement Migration (safe apply guide)

**Do not run against Production without explicit permission.**

Schema file: `schema/d1-engagement.sql`

## What it adds

| Table | Purpose |
| --- | --- |
| `site_views_daily` | Path × UTC day view counters (site-only) |
| `site_view_dedup` | Short-lived hashed dedup keys (≈3 days) |
| `site_view_budget` | Per-visitor daily counted-view budget |
| `comments` | Moderated guest comments |
| `comment_rate` | Rate-limit windows (hashed visitor) |

Idempotent: `CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`. Does **not** drop or alter `records`, `page_cache`, `media`, or auth tables.

## Pre-checks

1. Confirm target is **not** Production unless approved.
2. Snapshot / export current D1 (Cloudflare dashboard or `wrangler d1 export`).
3. Verify existing tables still present:

```sql
SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name;
```

Expected core tables include: `records`, `page_cache`, `media`, auth tables from `schema/d1-auth*.sql`.

4. Dry-run on a **local or preview** D1 binding first.

## Apply (preview / approved Production)

```bash
# Example — replace binding/database name with the real one for that environment
npx wrangler d1 execute <DATABASE_NAME> --file=schema/d1-engagement.sql
```

For Production, use the Production database name only after written approval, and prefer dashboard SQL with the same file contents if that is the team process.

## Post-checks

```sql
SELECT name FROM sqlite_master WHERE name IN (
  'site_views_daily', 'site_view_dedup', 'site_view_budget', 'comments', 'comment_rate'
);

PRAGMA table_info(comments);
PRAGMA table_info(site_views_daily);
```

Smoke:

- `POST /api/views` with valid path → `{ counted: true }` once, then duplicate.
- `POST /api/comments` on a published publication → `pending`.
- Admin `GET /api/stats` and comments moderation queue.

## Rollback / recovery

There is no destructive down-migration bundled. If needed after approval:

1. Restore from the pre-apply export/snapshot (preferred).
2. Or, only if explicitly approved, drop engagement tables (data loss for views/comments only):

```sql
DROP TABLE IF EXISTS comment_rate;
DROP TABLE IF EXISTS comments;
DROP TABLE IF EXISTS site_view_budget;
DROP TABLE IF EXISTS site_view_dedup;
DROP TABLE IF EXISTS site_views_daily;
```

Core CMS/auth data remains untouched by these drops.

## Privacy notes

- Raw IP addresses are **not** stored in engagement tables.
- Stored values are salted/hashed visitor keys with short retention for dedup/budget rows.
- Optional Production secrets: `VIEW_DEDUP_PEPPER`, `COMMENT_RATE_PEPPER` (otherwise falls back to `ADMIN_PASSWORD_SALT` when present).
