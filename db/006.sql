-- Distingue una ficha bloqueada de una pendiente de revisión.
ALTER TABLE providers ADD COLUMN suspended INTEGER NOT NULL DEFAULT 0 CHECK (suspended IN (0, 1));
