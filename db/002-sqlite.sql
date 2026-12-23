CREATE TRIGGER settings_history_update BEFORE UPDATE ON settings_history
BEGIN SELECT RAISE(ABORT, 'La versión de condiciones es inmutable'); END;
CREATE TRIGGER settings_history_delete BEFORE DELETE ON settings_history
BEGIN SELECT RAISE(ABORT, 'La versión de condiciones es inmutable'); END;
CREATE TRIGGER job_requests_update BEFORE UPDATE ON job_requests
BEGIN SELECT RAISE(ABORT, 'La clave del pedido es inmutable'); END;
CREATE TRIGGER job_requests_delete BEFORE DELETE ON job_requests
BEGIN SELECT RAISE(ABORT, 'La clave del pedido es inmutable'); END;
