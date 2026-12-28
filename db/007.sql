-- Sin completar filas para cuentas previas. Cada titular decide al volver.
CREATE TABLE pilot_consents (
  user_id TEXT NOT NULL REFERENCES users(id),
  version TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('driver','provider','admin')),
  accepted_at TEXT NOT NULL,
  terms INTEGER NOT NULL CHECK (terms=1),
  privacy INTEGER NOT NULL CHECK (privacy=1),
  documentation INTEGER,
  commercial INTEGER,
  service INTEGER,
  settings_at TEXT REFERENCES settings_history(updated_at),
  settings_json TEXT,
  documents_json TEXT NOT NULL,
  marketing INTEGER NOT NULL CHECK (marketing IN (0,1)),
  PRIMARY KEY (user_id,version),
  CHECK (
    (role='provider' AND COALESCE(documentation,0)=1 AND COALESCE(commercial,0)=1
      AND COALESCE(service,0)=1 AND settings_at IS NOT NULL AND settings_json IS NOT NULL)
    OR (role<>'provider' AND documentation IS NULL AND commercial IS NULL
      AND service IS NULL AND settings_at IS NULL AND settings_json IS NULL)
  )
);
-- Una baja o nueva elección no modifica la constancia original.
CREATE TABLE pilot_marketing (
  user_id TEXT NOT NULL,
  version TEXT NOT NULL,
  seq INTEGER NOT NULL CHECK (seq>0),
  enabled INTEGER NOT NULL CHECK (enabled IN (0,1)),
  recorded_at TEXT NOT NULL,
  PRIMARY KEY (user_id,version,seq),
  FOREIGN KEY (user_id,version) REFERENCES pilot_consents(user_id,version)
);
