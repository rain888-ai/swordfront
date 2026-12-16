-- 《剑阵天门 · SWORDFRONT》 Global Synced Leaderboard Schema (Cloudflare D1 / SQLite)
-- Run with: wrangler d1 execute swordfront-db --file=./schema.sql

CREATE TABLE IF NOT EXISTS players (
  client_id TEXT PRIMARY KEY,
  nickname TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS run_sessions (
  run_id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  week_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
);

CREATE TABLE IF NOT EXISTS scores_all (
  client_id TEXT PRIMARY KEY,
  nickname TEXT NOT NULL DEFAULT '',
  claimed INTEGER NOT NULL DEFAULT 0,
  score INTEGER NOT NULL,
  dist INTEGER NOT NULL,
  bosses INTEGER NOT NULL DEFAULT 0,
  swords INTEGER NOT NULL DEFAULT 1,
  build_tag TEXT NOT NULL DEFAULT '青冥剑阵',
  weapon_id TEXT NOT NULL DEFAULT 'qingming',
  duration_sec INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_scores_all_rank
  ON scores_all (claimed, score DESC, updated_at ASC);

CREATE TABLE IF NOT EXISTS scores_weekly (
  week_key TEXT NOT NULL,
  client_id TEXT NOT NULL,
  nickname TEXT NOT NULL DEFAULT '',
  claimed INTEGER NOT NULL DEFAULT 0,
  score INTEGER NOT NULL,
  dist INTEGER NOT NULL,
  bosses INTEGER NOT NULL DEFAULT 0,
  swords INTEGER NOT NULL DEFAULT 1,
  build_tag TEXT NOT NULL DEFAULT '青冥剑阵',
  weapon_id TEXT NOT NULL DEFAULT 'qingming',
  duration_sec INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (week_key, client_id)
);

CREATE INDEX IF NOT EXISTS idx_scores_weekly_rank
  ON scores_weekly (week_key, claimed, score DESC, updated_at ASC);
