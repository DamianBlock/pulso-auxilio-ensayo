-- Analítica propia de la calculadora. Una sesión anónima no se vincula a una
-- cuenta aunque la persona decida registrarse desde el mismo navegador.
CREATE TABLE price_events (
  event_id TEXT PRIMARY KEY CHECK (length(event_id) = 36),
  event_type TEXT NOT NULL CHECK (event_type IN ('open','estimate','ad')),
  account_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  visitor_key TEXT CHECK (visitor_key IS NULL OR length(visitor_key) = 64),
  created_at TEXT NOT NULL,
  service TEXT,
  vehicle_type TEXT CHECK (vehicle_type IN ('car','moto')),
  km INTEGER CHECK (km BETWEEN 1 AND 500),
  low_cents BIGINT,
  high_cents BIGINT,
  -- El disparador valida autor y servicio del cálculo al insertar. Cada
  -- evento vence según su propia fecha, incluso si se abrió el aviso después.
  estimate_id TEXT UNIQUE,
  CHECK ((account_id IS NULL) <> (visitor_key IS NULL)),
  CHECK (
    (event_type = 'estimate' AND estimate_id IS NULL AND service IS NOT NULL AND vehicle_type IS NOT NULL
      AND ((service = 'tow' AND km IS NOT NULL) OR (service <> 'tow' AND km IS NULL))
      AND low_cents IS NOT NULL AND high_cents IS NOT NULL AND low_cents > 0 AND high_cents >= low_cents)
    OR (event_type IN ('open','ad') AND vehicle_type IS NULL AND km IS NULL
      AND low_cents IS NULL AND high_cents IS NULL
      AND ((event_type = 'ad' AND estimate_id IS NOT NULL AND service IS NOT NULL)
        OR (event_type = 'open' AND estimate_id IS NULL AND service IS NULL)))
  )
);
CREATE INDEX price_events_date ON price_events(created_at);
CREATE INDEX price_events_account ON price_events(account_id, created_at) WHERE account_id IS NOT NULL;
CREATE INDEX price_events_visit ON price_events(visitor_key, created_at) WHERE visitor_key IS NOT NULL;
