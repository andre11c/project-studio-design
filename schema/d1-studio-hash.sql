-- Studio Hash balances. Additive and idempotent.
-- Do NOT run against Production without explicit permission.
-- SH is a game unit, not money or a financial instrument.

CREATE TABLE IF NOT EXISTS studio_hash_players (
  id TEXT PRIMARY KEY,
  balance INTEGER NOT NULL DEFAULT 0,
  total_earned INTEGER NOT NULL DEFAULT 0,
  level INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL DEFAULT 0,
  window_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS studio_hash_nonces (
  nonce TEXT PRIMARY KEY,
  player_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
