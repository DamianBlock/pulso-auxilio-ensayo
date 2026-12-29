-- Cada permiso es una decisión independiente del origen del teléfono.
-- Los contactos anteriores siguen sin permiso registrado.
CREATE TABLE prospect_permissions (
  prospect_id TEXT NOT NULL REFERENCES prospects(id),
  revision INTEGER NOT NULL CHECK (revision>1),
  channel TEXT NOT NULL CHECK (channel IN ('ninguno','whatsapp','llamada','ambos')),
  origin TEXT NOT NULL CHECK (origin IN ('visita','facebook','consulta','formulario','retiro')),
  authorized_on TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  purpose TEXT NOT NULL CHECK (purpose='piloto_prestadores'),
  CHECK ((channel='ninguno' AND origin='retiro') OR (channel<>'ninguno' AND origin<>'retiro')),
  PRIMARY KEY (prospect_id,revision)
);

CREATE TABLE privacy_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  request_type TEXT NOT NULL CHECK (request_type IN ('acceso','rectificacion','supresion','oposicion','baja')),
  created_at TEXT NOT NULL
);
CREATE INDEX privacy_by_user ON privacy_requests(user_id,created_at);
CREATE TABLE privacy_replies (
  request_id TEXT PRIMARY KEY REFERENCES privacy_requests(id),
  responder_id TEXT NOT NULL REFERENCES users(id),
  reply TEXT NOT NULL CHECK (length(reply) BETWEEN 5 AND 600),
  replied_at TEXT NOT NULL
);

-- Se preservan el presupuesto, el contrato y cada movimiento de origen.
CREATE TABLE job_additions (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES contracts(job_id),
  provider_id TEXT NOT NULL REFERENCES users(id),
  description TEXT NOT NULL CHECK (length(description) BETWEEN 3 AND 300),
  labor BIGINT NOT NULL CHECK (labor BETWEEN 0 AND 9007199254740991),
  materials BIGINT NOT NULL CHECK (materials BETWEEN 0 AND 9007199254740991),
  created_at TEXT NOT NULL,
  CHECK (labor+materials BETWEEN 1 AND 9007199254740991)
);
CREATE INDEX job_additions_job ON job_additions(job_id,created_at);
CREATE TABLE addition_decisions (
  addition_id TEXT PRIMARY KEY REFERENCES job_additions(id),
  driver_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('accepted','rejected')),
  commission_delta BIGINT NOT NULL CHECK (commission_delta BETWEEN 0 AND 9007199254740991),
  decided_at TEXT NOT NULL,
  CHECK (status='accepted' OR commission_delta=0)
);
-- La diferencia de comisión se calcula sobre la base completa, no por renglón.
CREATE VIEW effective_contracts AS
 SELECT c.job_id,c.provider_id,c.total+COALESCE(a.price,0) AS total,
   c.base+COALESCE(a.work_sum,0) AS base,c.commission+COALESCE(a.increase,0) AS commission
 FROM contracts c LEFT JOIN (
   SELECT x.job_id,SUM(x.labor+x.materials) AS price,SUM(x.labor) AS work_sum,SUM(d.commission_delta) AS increase
   FROM job_additions x JOIN addition_decisions d ON d.addition_id=x.id
   WHERE d.status='accepted' GROUP BY x.job_id
 ) a ON a.job_id=c.job_id;
CREATE VIEW effective_ledger AS
 SELECT l.id,l.job_id,l.provider_id,COALESCE(c.commission,l.amount) AS amount,l.kind,l.note,l.created_at
 FROM ledger l LEFT JOIN effective_contracts c ON c.job_id=l.job_id AND l.kind='charge';
