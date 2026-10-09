-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- Baja de cuenta pedida por la propia persona (ADR 0018). La columna guarda
-- cuándo lo pidió; la cuenta sigue funcionando con normalidad durante el plazo
-- de reflexión (14 días) y puede cancelarlo desde Ajustes. Pasado el plazo, la
-- tarea nocturna aplica la misma tumba que la baja administrativa (V15) y borra
-- además los datos personales que no forman parte de la conversación pública
-- (diario de ánimo, suscripciones push, marcadores, seguimientos, avatar).
-- Nula: no hay baja pedida.

ALTER TABLE users ADD COLUMN deletion_requested_at TIMESTAMP WITH TIME ZONE;
