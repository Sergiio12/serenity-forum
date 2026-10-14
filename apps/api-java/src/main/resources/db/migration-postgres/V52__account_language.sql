-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- Idioma de la cuenta (ADR 0027, segunda parte): el que el miembro eligió en
-- la interfaz, para que viaje con la sesión entre navegadores y para que los
-- correos que el foro le escribe (confirmación y resumen semanal) salgan en
-- ese idioma. Nulo = sin elección guardada: la interfaz sigue al navegador y
-- el correo sale en español. Código BCP-47 corto ('es', 'en'); no es un dato
-- sensible y no entra en la pista de auditoría.

ALTER TABLE user_settings ADD COLUMN lang VARCHAR(5);
