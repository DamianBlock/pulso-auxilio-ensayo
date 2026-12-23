-- El operador debe habilitar PostGIS antes de migrar. Este script no requiere superusuario.
CREATE INDEX providers_location ON providers USING gist (
  (ST_SetSRID(ST_MakePoint(lon, lat), 4326)::geography)
);
ALTER TABLE jobs ADD CONSTRAINT jobs_quote_ref
  FOREIGN KEY (quote_id, id, provider_id) REFERENCES quotes(id, job_id, provider_id);

CREATE FUNCTION pulso_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'El historial de % es inmutable', TG_TABLE_NAME;
END;
$$;
CREATE TRIGGER contracts_immutable BEFORE UPDATE OR DELETE ON contracts
  FOR EACH ROW EXECUTE FUNCTION pulso_append_only();
CREATE TRIGGER subscriptions_immutable BEFORE UPDATE OR DELETE ON subscriptions
  FOR EACH ROW EXECUTE FUNCTION pulso_append_only();
CREATE TRIGGER ledger_immutable BEFORE UPDATE OR DELETE ON ledger
  FOR EACH ROW EXECUTE FUNCTION pulso_append_only();
CREATE TRIGGER audit_immutable BEFORE UPDATE OR DELETE ON audit
  FOR EACH ROW EXECUTE FUNCTION pulso_append_only();

CREATE FUNCTION pulso_protect_quote() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM contracts WHERE job_id = OLD.job_id AND quote_id = OLD.id) THEN
    RAISE EXCEPTION 'El presupuesto contratado es inmutable';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER quotes_immutable BEFORE UPDATE ON quotes
  FOR EACH ROW EXECUTE FUNCTION pulso_protect_quote();
