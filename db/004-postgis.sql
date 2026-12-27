-- La validación del alta permite que avancen los pedidos históricos
-- sin reescribirlos ni inventar un destino.
CREATE FUNCTION pulso_require_tow_destination() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.service = 'tow' AND NEW.destination_address IS NULL THEN
    RAISE EXCEPTION 'La grúa requiere destino';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER jobs_new_tow BEFORE INSERT ON jobs
  FOR EACH ROW EXECUTE FUNCTION pulso_require_tow_destination();
CREATE TRIGGER jobs_route_fixed BEFORE UPDATE OF service, address, lat, lon, destination_address, destination_lat, destination_lon, route_m ON jobs
  FOR EACH ROW WHEN (NEW.service IS DISTINCT FROM OLD.service OR NEW.address IS DISTINCT FROM OLD.address
    OR NEW.lat IS DISTINCT FROM OLD.lat OR NEW.lon IS DISTINCT FROM OLD.lon
    OR NEW.destination_address IS DISTINCT FROM OLD.destination_address
    OR NEW.destination_lat IS DISTINCT FROM OLD.destination_lat OR NEW.destination_lon IS DISTINCT FROM OLD.destination_lon
    OR NEW.route_m IS DISTINCT FROM OLD.route_m)
  EXECUTE FUNCTION pulso_append_only();
CREATE TRIGGER quotes_distance_fixed BEFORE UPDATE OF distance_km ON quotes
  FOR EACH ROW WHEN (NEW.distance_km IS DISTINCT FROM OLD.distance_km)
  EXECUTE FUNCTION pulso_append_only();
