CREATE INDEX prospects_stage_followup ON prospects(stage, followup);
CREATE TRIGGER prospects_phone_insert BEFORE INSERT ON prospects
  WHEN NEW.phone GLOB '*[^0-9]*' BEGIN SELECT RAISE(ABORT, 'Teléfono inválido'); END;
CREATE TRIGGER prospects_phone_update BEFORE UPDATE OF phone ON prospects
  WHEN NEW.phone GLOB '*[^0-9]*' BEGIN SELECT RAISE(ABORT, 'Teléfono inválido'); END;
