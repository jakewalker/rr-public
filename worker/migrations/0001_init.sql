-- raceresults.site initial schema
-- Forward-only. Never edit after applying.

CREATE TABLE users (
  id                TEXT PRIMARY KEY,
  email             TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email_verified_at INTEGER,
  created_at        INTEGER NOT NULL
);

CREATE TABLE sites (
  id            TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subdomain     TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name  TEXT NOT NULL DEFAULT '',
  subtitle      TEXT NOT NULL DEFAULT '',
  accent_color  TEXT NOT NULL DEFAULT '#0f766e',
  default_units TEXT NOT NULL DEFAULT 'mi' CHECK (default_units IN ('km','mi')),
  is_published  INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX idx_sites_owner ON sites(owner_user_id);

CREATE TABLE races (
  id              TEXT PRIMARY KEY,
  site_id         TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  date            TEXT NOT NULL,
  distance_km     REAL NOT NULL,
  time_sec        INTEGER,
  race_website    TEXT,
  results_website TEXT,
  strava_activity TEXT,
  exclude_from_pb INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL
);
CREATE INDEX idx_races_site_date ON races(site_id, date);

CREATE TABLE goals (
  id         TEXT PRIMARY KEY,
  site_id    TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  text       TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'tbd' CHECK (status IN ('tbd','in-progress','done')),
  position   INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_goals_site ON goals(site_id, position);

CREATE TABLE magic_links (
  token_hash        TEXT PRIMARY KEY,
  email             TEXT NOT NULL COLLATE NOCASE,
  purpose           TEXT NOT NULL CHECK (purpose IN ('signup','login')),
  pending_subdomain TEXT,
  expires_at        INTEGER NOT NULL,
  consumed_at       INTEGER,
  ip                TEXT,
  created_at        INTEGER NOT NULL
);
CREATE INDEX idx_magic_links_expires ON magic_links(expires_at);

CREATE TABLE sessions (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  user_agent TEXT
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);
