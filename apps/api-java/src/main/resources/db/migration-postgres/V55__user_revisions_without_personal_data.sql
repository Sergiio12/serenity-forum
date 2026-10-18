-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- Historial de la fila de miembro sin datos personales (auditoría de seguridad
-- S-17, ADR 0034). Envers copiaba en users_aud, en cada revisión, el hash de la
-- contraseña, el secreto del segundo factor, el correo, la IP, la fecha de
-- nacimiento, la biografía, la ubicación, el género, la firma y la sección
-- visitada. Nada en la aplicación leía esos valores: la pista de auditoría
-- responde «quién tocó esta fila y cuándo», no «qué hash tenía entonces». Los
-- campos pasan a @NotAudited y las diez columnas desaparecen del historial,
-- con lo que hayan guardado; decisión del propietario del foro (2026-10-17).
-- Se conservan usuario, rol, sanciones y las marcas de alta, cambio y baja.

ALTER TABLE users_aud DROP COLUMN password_hash; -- guard:allow destructive-migration — S-17, ADR 0034
ALTER TABLE users_aud DROP COLUMN totp_secret; -- guard:allow destructive-migration — S-17, ADR 0034
ALTER TABLE users_aud DROP COLUMN email; -- guard:allow destructive-migration — S-17, ADR 0034
ALTER TABLE users_aud DROP COLUMN last_ip; -- guard:allow destructive-migration — S-17, ADR 0034
ALTER TABLE users_aud DROP COLUMN birth_date; -- guard:allow destructive-migration — S-17, ADR 0034
ALTER TABLE users_aud DROP COLUMN bio; -- guard:allow destructive-migration — S-17, ADR 0034
ALTER TABLE users_aud DROP COLUMN location; -- guard:allow destructive-migration — S-17, ADR 0034
ALTER TABLE users_aud DROP COLUMN gender; -- guard:allow destructive-migration — S-17, ADR 0034
ALTER TABLE users_aud DROP COLUMN signature; -- guard:allow destructive-migration — S-17, ADR 0034
ALTER TABLE users_aud DROP COLUMN last_section; -- guard:allow destructive-migration — S-17, ADR 0034
