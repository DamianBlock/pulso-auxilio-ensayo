-- Las invitaciones y códigos de recuperación se entregan al titular una sola vez.
-- Solo se persisten sus huellas. Las fechas son UTC en formato ISO.
CREATE TABLE pilot_invites (
  token_hash TEXT PRIMARY KEY CHECK (length(token_hash)=64),
  role TEXT NOT NULL CHECK (role IN ('driver','provider','admin')),
  expires_at TEXT NOT NULL,
  issued_by TEXT REFERENCES users(id),
  CHECK (role <> 'admin' OR issued_by IS NULL)
);
CREATE TABLE pilot_recovery (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE CHECK (length(token_hash)=64)
);
CREATE TABLE pilot_mail (
  token_hash TEXT PRIMARY KEY REFERENCES pilot_invites(token_hash) ON DELETE CASCADE,
  challenge TEXT NOT NULL CHECK (length(challenge)=64),
  expires_at TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  sent INTEGER NOT NULL CHECK (sent BETWEEN 1 AND 5),
  attempts INTEGER NOT NULL CHECK (attempts BETWEEN 0 AND 5)
);
CREATE TABLE pilot_verified (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email_hash TEXT NOT NULL UNIQUE CHECK (length(email_hash)=64),
  verified_at TEXT NOT NULL
);
CREATE INDEX pilot_invite_expiry ON pilot_invites(expires_at);
