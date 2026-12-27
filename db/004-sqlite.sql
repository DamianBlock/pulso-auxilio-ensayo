CREATE TRIGGER jobs_new_tow BEFORE INSERT ON jobs
WHEN NEW.service = 'tow' AND NEW.destination_address IS NULL
BEGIN SELECT RAISE(ABORT, 'La grúa requiere destino'); END;
CREATE TRIGGER jobs_route_fixed BEFORE UPDATE OF service, address, lat, lon, destination_address, destination_lat, destination_lon, route_m ON jobs
WHEN NEW.service IS NOT OLD.service OR NEW.address IS NOT OLD.address
  OR NEW.lat IS NOT OLD.lat OR NEW.lon IS NOT OLD.lon
  OR NEW.destination_address IS NOT OLD.destination_address
  OR NEW.destination_lat IS NOT OLD.destination_lat OR NEW.destination_lon IS NOT OLD.destination_lon
  OR NEW.route_m IS NOT OLD.route_m
BEGIN SELECT RAISE(ABORT, 'El recorrido es inmutable'); END;
CREATE TRIGGER quotes_distance_fixed BEFORE UPDATE OF distance_km ON quotes
WHEN NEW.distance_km IS NOT OLD.distance_km
BEGIN SELECT RAISE(ABORT, 'La distancia de la oferta es inmutable'); END;
