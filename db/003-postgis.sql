CREATE TRIGGER jobs_vehicle_type_fixed BEFORE UPDATE OF vehicle_type ON jobs
  FOR EACH ROW WHEN (OLD.vehicle_type IS DISTINCT FROM NEW.vehicle_type)
  EXECUTE FUNCTION pulso_append_only();
CREATE TRIGGER quotes_transport_fixed BEFORE UPDATE OF transport ON quotes
  FOR EACH ROW WHEN (OLD.transport IS DISTINCT FROM NEW.transport)
  EXECUTE FUNCTION pulso_append_only();
