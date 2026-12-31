-- No mezclar adjuntos de operación con los ejemplos del piloto.
CREATE TABLE verification_scope (
  id INTEGER PRIMARY KEY CHECK (id=1),
  simulation INTEGER NOT NULL CHECK (simulation IN (0,1))
);
CREATE TABLE verification_contacts (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('sms','email')),
  simulation INTEGER NOT NULL CHECK (simulation IN (0,1)),
  target_hash TEXT NOT NULL CHECK(length(target_hash)=64),
  code_hash TEXT CHECK(length(code_hash)=64),
  sent_at TEXT NOT NULL,
  attempts INTEGER NOT NULL CHECK (attempts BETWEEN 0 AND 5),
  window_start TEXT NOT NULL,
  sends INTEGER NOT NULL CHECK (sends BETWEEN 1 AND 5),
  verified_at TEXT,
  PRIMARY KEY(user_id,channel,simulation)
);
CREATE INDEX verification_contacts_dest ON verification_contacts(target_hash,sent_at);
-- Solo la última versión. El historial de acciones no incluye imágenes ni motivos.
CREATE TABLE verification_items (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  revision TEXT NOT NULL UNIQUE,
  simulation INTEGER NOT NULL CHECK (simulation IN (0,1)),
  ciphertext TEXT,
  expiry TEXT CHECK (length(expiry)=10),
  status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected')),
  submitted_at TEXT NOT NULL,
  reviewer TEXT REFERENCES users(id),
  reviewed_at TEXT,
  reason TEXT CHECK (length(reason) BETWEEN 5 AND 240),
  PRIMARY KEY(user_id,kind),
  CHECK ((simulation=1 OR status='rejected') = (ciphertext IS NULL)),
  CHECK ((status='rejected') = (reason IS NOT NULL)),
  CHECK ((status='pending') = (reviewer IS NULL)),
  CHECK ((status='pending') = (reviewed_at IS NULL))
);
CREATE INDEX verification_expiry ON verification_items(expiry,user_id) WHERE expiry IS NOT NULL;
CREATE TABLE verification_views (
  revision TEXT NOT NULL REFERENCES verification_items(revision) ON DELETE CASCADE,
  reviewer TEXT NOT NULL REFERENCES users(id),
  viewed_at TEXT NOT NULL,
  PRIMARY KEY(revision, reviewer)
);
CREATE TABLE verification_notifications (
  revision TEXT NOT NULL REFERENCES verification_items(revision) ON DELETE CASCADE,
  threshold INTEGER NOT NULL CHECK(threshold IN (-1,0,7,15,30)),
  created_at TEXT NOT NULL,
  PRIMARY KEY(revision,threshold)
);
