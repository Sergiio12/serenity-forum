-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- V36 — La notificación recuerda el mensaje, no solo el hilo.
--
-- Una respuesta, una reacción, una mención o una solución ocurren en un mensaje
-- concreto, pero la notificación solo guardaba el hilo: la campana abría el
-- hilo por la primera página y el lector tenía que buscar. Se añade el mensaje
-- (nulo para todo lo que no ocurre en uno: sanciones, seguimientos, muro,
-- conversaciones), y la pantalla del hilo, que ya sabe abrir la página de un
-- mensaje por su clave, hace el resto.
--
-- Sin clave foránea, a propósito: las notificaciones sobreviven al mensaje que
-- las causó (un mensaje retirado sigue siendo una respuesta que hubo), igual que
-- thread_id no la tiene. Las filas anteriores quedan a NULL y siguen abriendo el
-- hilo como hasta ahora. La tabla sombra recibe la misma columna porque Envers
-- valida el esquema al arrancar.

ALTER TABLE notifications ADD COLUMN post_id BIGINT;
ALTER TABLE notifications_aud ADD COLUMN post_id BIGINT;
