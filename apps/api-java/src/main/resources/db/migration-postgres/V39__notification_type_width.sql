-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- V39 — La sombra de auditoría de las notificaciones acepta cualquier tipo.
--
-- `notifications.type` es un VARCHAR(30) (V3), pero su sombra Envers
-- `notifications_aud.type` nació en V28 como ENUM cerrado con los dieciséis
-- tipos de entonces. Al añadir `TAG_THREAD` (etiquetas vigiladas, V38) la
-- inserción en la sombra fallaba con «Value not permitted for column». La
-- sombra pasa a tener el mismo tipo que la columna que refleja: un tipo de
-- notificación nuevo ya no exige una migración.

ALTER TABLE notifications_aud ALTER COLUMN type SET DATA TYPE VARCHAR(30);
