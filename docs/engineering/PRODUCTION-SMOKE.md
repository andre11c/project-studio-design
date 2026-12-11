# Production Smoke Scenario (permission-gated)

Run only after explicit user permission for Production testing.

## Goal

Verify auth, draft publication create (HTTP 200 not 400), public pages, and optionally engagement — **without** publishing unwanted content.

## Safe default

1. Login to `/admin/`.
2. Create a **draft** publication:
   - Title (Russian): any temporary title
   - Summary: short text
   - Slug: leave empty (must succeed after pipeline Deploy)
3. Confirm success toast / HTTP 200.
4. Delete the draft (or leave unpublished).
5. Logout.

## Optional (needs engagement migration + agreement)

- One comment on an already-published article → approve → delete.
- One page view check via admin stats.

## Do not

- Mass-create posts
- Publish to VC.ru / Telegram / VK
- Change Production Secrets during smoke unless separately approved
- Run destructive D1 SQL outside the approved migration guide
