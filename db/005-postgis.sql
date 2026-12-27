CREATE FUNCTION pulso_check_price_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.event_type='ad' AND NOT EXISTS (
    SELECT 1 FROM price_events e WHERE e.event_id=NEW.estimate_id AND e.event_type='estimate' AND e.service=NEW.service
      AND (e.account_id=NEW.account_id OR e.visitor_key=NEW.visitor_key)
  ) THEN
    RAISE EXCEPTION 'El anuncio requiere una consulta propia';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER price_events_owner BEFORE INSERT ON price_events
  FOR EACH ROW EXECUTE FUNCTION pulso_check_price_owner();
CREATE TRIGGER price_events_fixed BEFORE UPDATE ON price_events
  FOR EACH ROW EXECUTE FUNCTION pulso_append_only();
