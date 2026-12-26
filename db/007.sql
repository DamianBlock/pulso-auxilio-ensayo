-- Aceptación de términos y verificación de documentos de prestadores.
ALTER TABLE users ADD COLUMN terms_version TEXT;
ALTER TABLE users ADD COLUMN terms_accepted TEXT;
ALTER TABLE providers ADD COLUMN checks TEXT NOT NULL DEFAULT '{}';
