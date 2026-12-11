const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS site_views_daily (
    path TEXT NOT NULL,
    day TEXT NOT NULL,
    views INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (path, day)
  )`,
  `CREATE TABLE IF NOT EXISTS site_view_dedup (
    dedup_key TEXT PRIMARY KEY,
    path TEXT NOT NULL,
    day TEXT NOT NULL,
    seen_at TEXT NOT NULL
  )`,
  "CREATE INDEX IF NOT EXISTS site_view_dedup_day ON site_view_dedup (day)",
  `CREATE TABLE IF NOT EXISTS site_view_budget (
    visitor_hash TEXT NOT NULL,
    day TEXT NOT NULL,
    counted INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (visitor_hash, day)
  )`,
  `CREATE TABLE IF NOT EXISTS comments (
    id TEXT PRIMARY KEY,
    publication_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    body TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    ip_hash TEXT,
    parent_id TEXT
  )`,
  "CREATE INDEX IF NOT EXISTS comments_publication_status ON comments (publication_id, status, created_at)",
  "CREATE INDEX IF NOT EXISTS comments_status_created ON comments (status, created_at)",
  "CREATE INDEX IF NOT EXISTS comments_ip_created ON comments (ip_hash, created_at)",
  `CREATE TABLE IF NOT EXISTS comment_rate (
    visitor_hash TEXT NOT NULL,
    window_start TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (visitor_hash, window_start)
  )`
];

let pending = null;

export async function ensureEngagement(env) {
  if (!env?.DB) return false;
  if (!pending) {
    pending = (async () => {
      for (const sql of STATEMENTS) {
        const statement = env.DB.prepare(sql);
        if (typeof statement.run === "function") await statement.run();
        else await statement.bind().run();
      }
    })().catch((error) => {
      pending = null;
      throw error;
    });
  }
  await pending;
  return true;
}
