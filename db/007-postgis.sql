CREATE TRIGGER pilot_consents_immutable BEFORE UPDATE OR DELETE ON pilot_consents
  FOR EACH ROW EXECUTE FUNCTION pulso_append_only();
CREATE TRIGGER pilot_marketing_immutable BEFORE UPDATE OR DELETE ON pilot_marketing
  FOR EACH ROW EXECUTE FUNCTION pulso_append_only();
