-- DDL común. No agregar semillas ni parámetros comerciales a esta migración.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('driver', 'provider', 'admin')),
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE INDEX sessions_expiry ON sessions(expires_at);

CREATE TABLE zones (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  department TEXT NOT NULL,
  province TEXT NOT NULL,
  country TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lon DOUBLE PRECISION NOT NULL CHECK (lon BETWEEN -180 AND 180),
  radius_km DOUBLE PRECISION NOT NULL CHECK (radius_km > 0),
  active INTEGER NOT NULL CHECK (active IN (0, 1)),
  UNIQUE (country, province, department, name)
);

CREATE TABLE providers (
  id TEXT PRIMARY KEY REFERENCES users(id),
  services TEXT NOT NULL,
  zone_id TEXT NOT NULL REFERENCES zones(id),
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lon DOUBLE PRECISION NOT NULL CHECK (lon BETWEEN -180 AND 180),
  radius_km DOUBLE PRECISION NOT NULL CHECK (radius_km > 0),
  schedule TEXT NOT NULL,
  available INTEGER NOT NULL CHECK (available IN (0, 1)),
  approved INTEGER NOT NULL CHECK (approved IN (0, 1)),
  bio TEXT NOT NULL
);
CREATE INDEX providers_by_zone ON providers(zone_id, approved, available);
CREATE INDEX providers_radius ON providers(radius_km);

CREATE TABLE settings (
  id TEXT PRIMARY KEY CHECK (id = 'main'),
  commission_bps INTEGER NOT NULL CHECK (commission_bps BETWEEN 0 AND 10000),
  commission_enabled INTEGER NOT NULL CHECK (commission_enabled IN (0, 1)),
  cash_enabled INTEGER NOT NULL CHECK (cash_enabled IN (0, 1)),
  transfer_enabled INTEGER NOT NULL CHECK (transfer_enabled IN (0, 1)),
  free_registration INTEGER NOT NULL CHECK (free_registration IN (0, 1)),
  monthly_cents BIGINT NOT NULL CHECK (monthly_cents BETWEEN 0 AND 9007199254740991),
  promo_until TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  registration_cents BIGINT NOT NULL DEFAULT 0 CHECK (registration_cents BETWEEN 0 AND 9007199254740991),
  CHECK ((free_registration = 1) = (registration_cents = 0)),
  CHECK (cash_enabled + transfer_enabled >= 1)
);

CREATE TABLE subscriptions (
  provider_id TEXT PRIMARY KEY REFERENCES users(id),
  terms TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  driver_id TEXT NOT NULL REFERENCES users(id),
  zone_id TEXT NOT NULL REFERENCES zones(id),
  service TEXT NOT NULL,
  vehicle TEXT NOT NULL,
  description TEXT NOT NULL,
  address TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lon DOUBLE PRECISION NOT NULL CHECK (lon BETWEEN -180 AND 180),
  status TEXT NOT NULL CHECK (status IN ('open', 'accepted', 'en_route', 'arrived', 'working', 'completed', 'cancelled')),
  provider_id TEXT REFERENCES users(id),
  quote_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  personal_provider_id TEXT REFERENCES users(id),
  UNIQUE (id, quote_id, provider_id),
  CHECK ((quote_id IS NULL) = (provider_id IS NULL)),
  CHECK (status IN ('open', 'cancelled') OR provider_id IS NOT NULL),
  CHECK (status <> 'open' OR provider_id IS NULL),
  CHECK (personal_provider_id IS NULL OR provider_id IS NULL OR provider_id = personal_provider_id),
-- @sqlite   FOREIGN KEY (quote_id, id, provider_id) REFERENCES quotes(id, job_id, provider_id),
  CHECK (provider_id <> driver_id)
);
CREATE INDEX jobs_driver ON jobs(driver_id, created_at DESC);
CREATE INDEX jobs_provider ON jobs(provider_id, created_at DESC);
CREATE INDEX jobs_open ON jobs(service, zone_id, created_at DESC) WHERE status = 'open';
CREATE INDEX jobs_status ON jobs(status, created_at DESC);
CREATE INDEX jobs_time ON jobs(created_at DESC);

CREATE TABLE quotes (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id),
  provider_id TEXT NOT NULL REFERENCES users(id),
  travel BIGINT NOT NULL CHECK (travel BETWEEN 0 AND 9007199254740991),
  labor BIGINT NOT NULL CHECK (labor BETWEEN 0 AND 9007199254740991),
  extra BIGINT NOT NULL CHECK (extra BETWEEN 0 AND 9007199254740991),
  materials BIGINT NOT NULL CHECK (materials BETWEEN 0 AND 9007199254740991),
  parts BIGINT NOT NULL CHECK (parts BETWEEN 0 AND 9007199254740991),
  other BIGINT NOT NULL CHECK (other BETWEEN 0 AND 9007199254740991),
  note TEXT NOT NULL,
  eta_min INTEGER NOT NULL CHECK (eta_min >= 0),
  created_at TEXT NOT NULL,
  UNIQUE (job_id, provider_id),
  UNIQUE (id, job_id, provider_id),
  CHECK (travel + labor + extra + materials + parts + other <= 9007199254740991)
);
CREATE INDEX quotes_provider ON quotes(provider_id, created_at DESC);

CREATE TABLE contracts (
  job_id TEXT PRIMARY KEY REFERENCES jobs(id),
  quote_id TEXT NOT NULL,
  provider_id TEXT NOT NULL REFERENCES users(id),
  total BIGINT NOT NULL CHECK (total BETWEEN 0 AND 9007199254740991),
  base BIGINT NOT NULL CHECK (base BETWEEN 0 AND total),
  commission BIGINT NOT NULL CHECK (commission BETWEEN 0 AND base),
  terms TEXT NOT NULL,
  payment TEXT NOT NULL CHECK (payment IN ('cash', 'transfer')),
  created_at TEXT NOT NULL,
  UNIQUE (job_id, provider_id, commission),
  FOREIGN KEY (job_id, quote_id, provider_id) REFERENCES jobs(id, quote_id, provider_id),
  FOREIGN KEY (quote_id, job_id, provider_id) REFERENCES quotes(id, job_id, provider_id)
);
CREATE INDEX contracts_provider ON contracts(provider_id, created_at DESC);

CREATE TABLE events (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id),
  actor_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX events_job ON events(job_id, created_at);

CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id),
  actor_id TEXT NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX messages_job ON messages(job_id, created_at);

CREATE TABLE reviews (
  job_id TEXT PRIMARY KEY REFERENCES jobs(id),
  provider_id TEXT NOT NULL REFERENCES users(id),
  driver_id TEXT NOT NULL REFERENCES users(id),
  stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  CHECK (provider_id <> driver_id)
);
CREATE INDEX reviews_provider ON reviews(provider_id, created_at DESC);

CREATE TABLE incidents (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id),
  actor_id TEXT NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  resolution TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX incidents_job ON incidents(job_id, created_at);
CREATE INDEX incidents_open ON incidents(created_at) WHERE resolution IS NULL;

CREATE TABLE ledger (
  id TEXT PRIMARY KEY,
  job_id TEXT UNIQUE REFERENCES jobs(id),
  provider_id TEXT NOT NULL REFERENCES users(id),
  amount BIGINT NOT NULL CHECK (amount BETWEEN -9007199254740991 AND 9007199254740991),
  kind TEXT NOT NULL CHECK (kind IN ('charge', 'payment')),
  note TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (job_id, provider_id, amount) REFERENCES contracts(job_id, provider_id, commission),
  CHECK ((kind = 'charge' AND amount >= 0 AND job_id IS NOT NULL)
      OR (kind = 'payment' AND amount < 0 AND job_id IS NULL))
);
CREATE INDEX ledger_provider ON ledger(provider_id, created_at DESC);
CREATE INDEX ledger_time ON ledger(created_at DESC);

CREATE TABLE exemptions (
  id TEXT PRIMARY KEY,
  provider_id TEXT NOT NULL REFERENCES users(id),
  driver_id TEXT NOT NULL REFERENCES users(id),
  evidence TEXT NOT NULL,
  approved INTEGER NOT NULL CHECK (approved IN (0, 1)),
  created_at TEXT NOT NULL,
  UNIQUE (provider_id, driver_id),
  CHECK (provider_id <> driver_id)
);
CREATE INDEX exemptions_driver ON exemptions(driver_id, approved);

CREATE TABLE audit (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL,
  detail TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX audit_time ON audit(created_at DESC);
