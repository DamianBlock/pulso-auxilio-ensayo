-- Correo opcional. Todavía no se verifica, así que no prueba identidad.
ALTER TABLE users ADD COLUMN email TEXT;
CREATE UNIQUE INDEX users_email ON users(email) WHERE email IS NOT NULL;
