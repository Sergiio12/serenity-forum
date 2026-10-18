-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- Verificación del correo en el alta (auditoría de seguridad S-18, ADR 0035).
-- Cuando el foro tiene correo saliente, una cuenta nueva no entra hasta abrir
-- el enlace que recibe; así el alta responde igual exista o no la dirección y
-- deja de confirmar quién es miembro. La columna guarda el instante de la
-- confirmación: nula mientras se espera. Las cuentas que ya existen se dan
-- por verificadas en el momento de su alta: nada cambia para ellas.

ALTER TABLE users ADD COLUMN email_verified_at TIMESTAMP(6) WITH TIME ZONE;
UPDATE users SET email_verified_at = created_at WHERE email_verified_at IS NULL;
