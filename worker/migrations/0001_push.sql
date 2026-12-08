CREATE TABLE devices (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  subscription TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  schedule_write TEXT,
  expires_at INTEGER NOT NULL
);
CREATE INDEX devices_expiry ON devices(expires_at);

CREATE TABLE jobs (
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  due INTEGER NOT NULL,
  next_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  lease TEXT,
  state TEXT NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting','sent','dead','canceled')),
  kind TEXT NOT NULL DEFAULT 'reminder' CHECK (kind IN ('reminder','test')),
  PRIMARY KEY (device_id, id)
);
CREATE INDEX jobs_waiting ON jobs(state, next_at) WHERE state = 'waiting';
CREATE INDEX jobs_expiry ON jobs(expires_at);

CREATE TABLE rate_windows (
  bucket TEXT PRIMARY KEY,
  hits INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX rate_expiry ON rate_windows(expires_at);
