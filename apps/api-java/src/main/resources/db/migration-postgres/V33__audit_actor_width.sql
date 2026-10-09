-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- V33 — El actor de las pistas cabe entero cuando es un correo.
--
-- Las dos pistas (la de auditoría y el diario de eventos) guardan en `actor` el
-- nombre de quien hizo algo. En los accesos rechazados ese valor no es un
-- nombre de cuenta: es el identificador que el visitante escribió, y el acceso
-- admite el correo electrónico. Los correos caben en `users.email` con 120
-- caracteres, pero las columnas nacieron en V18 y V29 con 20, de modo que un
-- intento de acceso con un correo corriente —"nombre.apellido@empresa.com"—
-- reventaba la inserción y el endpoint de acceso respondía 500 en lugar de 401.
--
-- Se ensanchan las dos columnas al mismo ancho que el correo. Es un cambio de
-- tipo sin reescritura de datos: ninguna fila existente puede superar los 20
-- caracteres, porque las que lo habrían intentado nunca llegaron a guardarse.
-- `SET DATA TYPE` conserva el NOT NULL de `audit_log.actor` y es la misma
-- sintaxis en H2 y en PostgreSQL.

ALTER TABLE audit_log ALTER COLUMN actor SET DATA TYPE VARCHAR(120);
ALTER TABLE event_journal ALTER COLUMN actor SET DATA TYPE VARCHAR(120);
