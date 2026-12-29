CREATE INDEX prospects_stage_followup ON prospects(stage, followup);
ALTER TABLE prospects ADD CONSTRAINT prospects_phone_digits CHECK (phone ~ '^[0-9]{10}$');
