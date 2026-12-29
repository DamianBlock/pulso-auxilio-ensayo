-- La asistencia móvil requiere confirmación explícita aun en fichas verificadas.
ALTER TABLE prospects ADD COLUMN mobile_since TEXT NOT NULL DEFAULT ''
  CHECK (mobile_since='' OR (length(mobile_since)=24 AND stage='verificado'));
