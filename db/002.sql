-- Vincular el reintento al titular sin exponer la clave en los listados.
CREATE UNIQUE INDEX jobs_owner ON jobs(id, driver_id);
CREATE TABLE job_requests (
  driver_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  job_id TEXT NOT NULL UNIQUE,
  PRIMARY KEY (driver_id, request_id),
  FOREIGN KEY (job_id, driver_id) REFERENCES jobs(id, driver_id)
);

-- Cada versión conserva todos los valores. El punto de partida de una base
-- actualizada es el último estado comprobable, sin inferir versiones anteriores.
CREATE TABLE settings_history (
  updated_at TEXT PRIMARY KEY,
  actor_id TEXT REFERENCES users(id),
  commission_bps INTEGER NOT NULL,
  commission_enabled INTEGER NOT NULL,
  cash_enabled INTEGER NOT NULL,
  transfer_enabled INTEGER NOT NULL,
  free_registration INTEGER NOT NULL,
  monthly_cents BIGINT NOT NULL,
  registration_cents BIGINT NOT NULL,
  promo_until TEXT NOT NULL
);
INSERT INTO settings_history
  (updated_at,actor_id,commission_bps,commission_enabled,cash_enabled,transfer_enabled,
   free_registration,monthly_cents,registration_cents,promo_until)
  SELECT updated_at,NULL,commission_bps,commission_enabled,cash_enabled,transfer_enabled,
         free_registration,monthly_cents,registration_cents,promo_until FROM settings WHERE id='main';
