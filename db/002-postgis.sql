CREATE TRIGGER settings_history_immutable BEFORE UPDATE OR DELETE ON settings_history
  FOR EACH ROW EXECUTE FUNCTION pulso_append_only();
CREATE TRIGGER job_requests_immutable BEFORE UPDATE OR DELETE ON job_requests
  FOR EACH ROW EXECUTE FUNCTION pulso_append_only();
