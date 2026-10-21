-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- Minimización de la fecha de nacimiento (auditoría de seguridad S-06, ADR 0033).
-- La fecha completa deja de salir del servidor salvo para su dueño: el perfil
-- público muestra día, mes y edad, y solo si la persona lo permite. Esta
-- preferencia es ese permiso. Verdadero por defecto para no cambiar lo que
-- cada miembro ya decidió al rellenar la fecha («pública»); quien no quiera
-- aparecer en el widget de cumpleaños ni mostrar su edad lo apaga en Ajustes.

ALTER TABLE user_settings ADD COLUMN show_birthday BOOLEAN NOT NULL DEFAULT TRUE;
