CREATE TRIGGER jobs_vehicle_type_fixed BEFORE UPDATE OF vehicle_type ON jobs
WHEN NEW.vehicle_type <> OLD.vehicle_type
BEGIN SELECT RAISE(ABORT, 'El tipo de vehículo del pedido es inmutable'); END;
CREATE TRIGGER quotes_transport_fixed BEFORE UPDATE OF transport ON quotes
WHEN NEW.transport <> OLD.transport
BEGIN SELECT RAISE(ABORT, 'El medio de llegada presupuestado es inmutable'); END;
