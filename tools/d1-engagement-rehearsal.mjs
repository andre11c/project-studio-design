/**
 * Isolated D1 engagement migration rehearsal using node:sqlite (in-memory).
 * Does NOT touch Production D1 or the Cloudflare remote binding.
 *
 * Simulates: core schema → auth-ish minimal → engagement → re-apply → cascade-ish delete.
 */
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];
function check(name, value) {
  if (!value) failures.push(name);
}

function tableNames(db) {
  return db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all()
    .map((row) => row.name);
}

function indexNames(db) {
  return db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all()
    .map((row) => row.name);
}

const coreSql = readFileSync(join(root, "schema/d1.sql"), "utf8");
const engagementSql = readFileSync(join(root, "schema/d1-engagement.sql"), "utf8");

const db = new DatabaseSync(":memory:");

// 1) Baseline core schema + sample publication (old data compatibility)
db.exec(coreSql);
db.prepare(
  "INSERT INTO records (id, kind, status, position, updated_at, body) VALUES (?, ?, ?, ?, ?, ?)"
).run(
  "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
  "publication",
  "published",
  1,
  new Date().toISOString(),
  JSON.stringify({
    slug: "legacy-post",
    title: "Legacy",
    summary: "Old row before engagement migration.",
    category: "articles",
    date: "2024-01-01",
    author: "",
    sourceName: "",
    sourceUrl: "",
    coverKey: "",
    blocks: []
  })
);
check("core tables present", tableNames(db).includes("records") && tableNames(db).includes("page_cache"));
check("legacy publication intact before engagement", db.prepare("SELECT COUNT(*) AS n FROM records").get().n === 1);

// 2) Apply engagement migration
db.exec(engagementSql);
const afterFirst = tableNames(db);
check("engagement tables created", [
  "site_views_daily",
  "site_view_dedup",
  "site_view_budget",
  "comments",
  "comment_rate"
].every((name) => afterFirst.includes(name)));
check("legacy data survives first migration", db.prepare("SELECT id FROM records WHERE id = ?").get("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee")?.id);

// 3) Idempotent re-apply
db.exec(engagementSql);
check("idempotent second apply keeps tables", tableNames(db).filter((name) => name.startsWith("site_") || name.startsWith("comment")).length >= 5);
check("indexes present", indexNames(db).includes("comments_publication_status") && indexNames(db).includes("site_view_dedup_day"));

// 4) Write engagement rows compatible with app code
db.prepare("INSERT INTO site_views_daily (path, day, views) VALUES (?, ?, 1)").run("/publications/legacy-post/", "2026-12-11");
db.prepare("INSERT OR IGNORE INTO site_view_dedup (dedup_key, path, day, seen_at) VALUES (?, ?, ?, ?)").run("k1", "/publications/legacy-post/", "2026-12-11", new Date().toISOString());
db.prepare("INSERT OR IGNORE INTO site_view_budget (visitor_hash, day, counted) VALUES (?, ?, 1)").run("vh1", "2026-12-11");
db.prepare(
  "INSERT INTO comments (id, publication_id, author_name, body, status, created_at, ip_hash, parent_id) VALUES (?, ?, ?, ?, 'pending', ?, ?, NULL)"
).run("11111111-1111-1111-1111-111111111111", "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", "Reader", "Hello", new Date().toISOString(), "hash");
db.prepare("INSERT OR IGNORE INTO comment_rate (visitor_hash, window_start, count) VALUES (?, ?, 1)").run("vh2", new Date().toISOString());
check("engagement writes ok", db.prepare("SELECT views FROM site_views_daily").get().views === 1);
check("comment pending", db.prepare("SELECT status FROM comments").get().status === "pending");

// 5) Soft cascade as implemented in API (no FK enforced in schema — application delete)
db.prepare("DELETE FROM comments WHERE publication_id = ?").run("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");
db.prepare("DELETE FROM records WHERE id = ?").run("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");
check("app cascade leaves no orphan comments", db.prepare("SELECT COUNT(*) AS n FROM comments").get().n === 0);
check("publication removed", db.prepare("SELECT COUNT(*) AS n FROM records").get().n === 0);

// 6) Recovery simulation: failed mid-migration should not wipe core if engagement SQL is additive only
const db2 = new DatabaseSync(":memory:");
db2.exec(coreSql);
db2.prepare(
  "INSERT INTO records (id, kind, status, position, updated_at, body) VALUES (?, 'publication', 'draft', 1, ?, ?)"
).run("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", new Date().toISOString(), JSON.stringify({ slug: "x", title: "t", summary: "s", category: "articles", date: "2026-01-01", author: "", sourceName: "", sourceUrl: "", coverKey: "", blocks: [] }));
try {
  db2.exec(`${engagementSql}\nSELECT boom FROM missing;`);
  check("broken migration should throw", false);
} catch {
  check("broken migration throws", true);
}
check("core intact after failed append", db2.prepare("SELECT COUNT(*) AS n FROM records").get().n === 1);
// complete migration after failure
db2.exec(engagementSql);
check("retry engagement after failure succeeds", tableNames(db2).includes("comments"));

// 7) Document: no FK from comments → records (by design for additive migrate without PRAGMA issues)
const fk = db.prepare("PRAGMA foreign_key_list(comments)").all();
check("no enforced FK on comments (app cascade)", fk.length === 0);

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("d1 engagement rehearsal ok");
console.log("note: local node:sqlite only — not Cloudflare remote D1 concurrency proof");
