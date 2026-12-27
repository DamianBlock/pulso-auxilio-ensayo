-- Solo el dueño de un cálculo puede registrar un clic en su anuncio.
CREATE TRIGGER price_events_owner BEFORE INSERT ON price_events
WHEN NEW.event_type='ad' AND NOT EXISTS (
  SELECT 1 FROM price_events e WHERE e.event_id=NEW.estimate_id AND e.event_type='estimate' AND e.service=NEW.service
    AND (e.account_id=NEW.account_id OR e.visitor_key=NEW.visitor_key)
)
BEGIN SELECT RAISE(ABORT, 'El anuncio requiere una consulta propia'); END;
CREATE TRIGGER price_events_fixed BEFORE UPDATE ON price_events
BEGIN SELECT RAISE(ABORT, 'El evento de consulta es inmutable'); END;
