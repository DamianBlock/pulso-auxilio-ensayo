-- Agenda privada del prestador. No comparte identificadores de pedidos,
-- exenciones ni asientos con el mercado de DaleGo.
CREATE TABLE workshop_clients (
  provider_id TEXT NOT NULL REFERENCES users(id),
  id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision>0),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  phone TEXT NOT NULL CHECK (length(phone)<=32),
  vehicle TEXT NOT NULL CHECK (length(vehicle)<=80),
  notes TEXT NOT NULL CHECK (length(notes)<=300),
  origin TEXT NOT NULL CHECK (origin IN ('propio','whatsapp','qr')),
  PRIMARY KEY (provider_id,id)
);

-- Cada ajuste agrega una versión. El PDF puede reconstruirse con los datos
-- del momento aunque luego cambie la ficha del cliente.
CREATE TABLE workshop_works (
  provider_id TEXT NOT NULL,
  id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision>0),
  client_id TEXT NOT NULL,
  client_name TEXT NOT NULL,
  vehicle TEXT NOT NULL,
  origin TEXT NOT NULL CHECK (origin IN ('propio','whatsapp','qr')),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 2 AND 100),
  detail TEXT NOT NULL CHECK (length(detail)<=500),
  work_date TEXT NOT NULL,
  work_time TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('quote','scheduled','completed','cancelled')),
  labor_cents BIGINT NOT NULL CHECK (labor_cents BETWEEN 0 AND 1000000000),
  materials_cents BIGINT NOT NULL CHECK (materials_cents BETWEEN 0 AND 1000000000),
  travel_cents BIGINT NOT NULL CHECK (travel_cents BETWEEN 0 AND 1000000000),
  other_cents BIGINT NOT NULL CHECK (other_cents BETWEEN 0 AND 1000000000),
  total_cents BIGINT NOT NULL CHECK (total_cents=labor_cents+materials_cents+travel_cents+other_cents),
  commission_cents BIGINT NOT NULL DEFAULT 0 CHECK (commission_cents=0),
  recorded_at TEXT NOT NULL,
  PRIMARY KEY (provider_id,id,revision),
  FOREIGN KEY (provider_id,client_id) REFERENCES workshop_clients(provider_id,id)
);
CREATE UNIQUE INDEX workshop_work_closed ON workshop_works(provider_id,id)
  WHERE status IN ('completed','cancelled');

CREATE TABLE workshop_reminders (
  provider_id TEXT NOT NULL,
  id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision>0),
  client_id TEXT NOT NULL,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 2 AND 100),
  due_date TEXT NOT NULL,
  done INTEGER NOT NULL CHECK (done IN (0,1)),
  PRIMARY KEY (provider_id,id),
  FOREIGN KEY (provider_id,client_id) REFERENCES workshop_clients(provider_id,id)
);

CREATE TABLE workshop_expenses (
  provider_id TEXT NOT NULL REFERENCES users(id),
  id TEXT NOT NULL,
  expense_date TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('fuel','other')),
  detail TEXT NOT NULL CHECK (length(detail)<=180),
  amount_cents BIGINT NOT NULL CHECK (amount_cents BETWEEN 1 AND 1000000000),
  recorded_at TEXT NOT NULL,
  PRIMARY KEY (provider_id,id)
);

CREATE TABLE workshop_cards (
  provider_id TEXT PRIMARY KEY REFERENCES users(id),
  revision INTEGER NOT NULL CHECK (revision>0),
  alias TEXT NOT NULL CHECK (length(alias) BETWEEN 2 AND 70),
  description TEXT NOT NULL CHECK (length(description)<=220),
  hours TEXT NOT NULL CHECK (length(hours) BETWEEN 2 AND 90),
  zone TEXT NOT NULL CHECK (length(zone) BETWEEN 2 AND 80),
  token TEXT UNIQUE,
  revised_at TEXT NOT NULL
);

CREATE TABLE workshop_inquiries (
  provider_id TEXT NOT NULL REFERENCES users(id),
  id TEXT NOT NULL,
  driver_id TEXT NOT NULL REFERENCES users(id),
  alias TEXT NOT NULL CHECK (length(alias) BETWEEN 2 AND 80),
  detail TEXT NOT NULL CHECK (length(detail) BETWEEN 3 AND 300),
  created_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','converted','archived')),
  client_id TEXT,
  PRIMARY KEY (provider_id,id),
  FOREIGN KEY (provider_id,client_id) REFERENCES workshop_clients(provider_id,id),
  CHECK ((status='converted')=(client_id IS NOT NULL)),
  CHECK (provider_id<>driver_id)
);
CREATE UNIQUE INDEX workshop_one_pending ON workshop_inquiries(driver_id,provider_id) WHERE status='pending';
CREATE INDEX workshop_quota ON workshop_inquiries(driver_id,created_at);

-- Reintentos de la misma cuenta. Guardar huellas, nunca otra copia del formulario.
CREATE TABLE workshop_requests (
  actor_id TEXT NOT NULL REFERENCES users(id),
  request_id TEXT NOT NULL,
  digest TEXT NOT NULL CHECK (length(digest)=64),
  saved_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (actor_id,request_id)
);
