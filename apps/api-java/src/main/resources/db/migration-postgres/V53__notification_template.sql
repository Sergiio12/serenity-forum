-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- V53 — La notificación guarda lo que dice, no solo cómo se dijo en castellano.
--
-- Hasta ahora `message` era el texto ya compuesto («nube_tinta respondió en
-- «Dormir mejor».») y se mostraba tal cual, en castellano, a cualquier lector.
-- Desde ahora se guardan además la plantilla («{0} respondió en «{1}».», que
-- es la clave del diccionario del servidor) y los argumentos (un JSON con el
-- texto libre tal cual y los sustantivos traducibles como {"key": "…"}), y la
-- API compone el texto en el idioma de quien lee al servirla. `message` se
-- mantiene con el castellano: las filas anteriores no tienen plantilla y se
-- sirven como siempre, y quien no pida otro idioma recibe exactamente el mismo
-- texto que antes. Ambas columnas son nulas para que la migración no toque las
-- filas existentes. La tabla sombra recibe las mismas columnas porque Envers
-- valida el esquema al arrancar.

ALTER TABLE notifications ADD COLUMN template VARCHAR(300);
ALTER TABLE notifications ADD COLUMN args VARCHAR(600);
ALTER TABLE notifications_aud ADD COLUMN template VARCHAR(300);
ALTER TABLE notifications_aud ADD COLUMN args VARCHAR(600);
