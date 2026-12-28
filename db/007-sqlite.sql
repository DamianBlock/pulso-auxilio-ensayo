CREATE TRIGGER pilot_consents_update BEFORE UPDATE ON pilot_consents
BEGIN SELECT RAISE(ABORT,'La aceptación es inmutable'); END;
CREATE TRIGGER pilot_consents_delete BEFORE DELETE ON pilot_consents
BEGIN SELECT RAISE(ABORT,'La aceptación es inmutable'); END;
CREATE TRIGGER pilot_marketing_update BEFORE UPDATE ON pilot_marketing
BEGIN SELECT RAISE(ABORT,'La elección es inmutable'); END;
CREATE TRIGGER pilot_marketing_delete BEFORE DELETE ON pilot_marketing
BEGIN SELECT RAISE(ABORT,'La elección es inmutable'); END;
