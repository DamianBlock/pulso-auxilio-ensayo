CREATE TRIGGER workshop_works_immutable BEFORE UPDATE OR DELETE ON workshop_works
  FOR EACH ROW EXECUTE FUNCTION pulso_append_only();
CREATE TRIGGER workshop_expenses_immutable BEFORE UPDATE OR DELETE ON workshop_expenses
  FOR EACH ROW EXECUTE FUNCTION pulso_append_only();
CREATE TRIGGER workshop_requests_immutable BEFORE UPDATE OR DELETE ON workshop_requests
  FOR EACH ROW EXECUTE FUNCTION pulso_append_only();
