CREATE TRIGGER prospect_permissions_immutable BEFORE UPDATE OR DELETE ON prospect_permissions
  FOR EACH ROW EXECUTE FUNCTION pulso_append_only();
CREATE TRIGGER privacy_requests_immutable BEFORE UPDATE OR DELETE ON privacy_requests
  FOR EACH ROW EXECUTE FUNCTION pulso_append_only();
CREATE TRIGGER privacy_replies_immutable BEFORE UPDATE OR DELETE ON privacy_replies
  FOR EACH ROW EXECUTE FUNCTION pulso_append_only();
CREATE TRIGGER job_additions_immutable BEFORE UPDATE OR DELETE ON job_additions
  FOR EACH ROW EXECUTE FUNCTION pulso_append_only();
CREATE TRIGGER addition_decisions_immutable BEFORE UPDATE OR DELETE ON addition_decisions
  FOR EACH ROW EXECUTE FUNCTION pulso_append_only();
