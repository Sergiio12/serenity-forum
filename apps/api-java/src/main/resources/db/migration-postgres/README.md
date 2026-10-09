# Migraciones PostgreSQL

Esta carpeta contiene el dialecto PostgreSQL del historial Flyway de Serenity.

- `application-postgres.yml` activa esta ubicación en lugar de `db/migration`.
- Las versiones y el orden son los mismos que en la ubicación H2 por defecto.
- No se editan las migraciones H2 históricas: cada migración futura debe añadirse
  aquí y en `db/migration/` con la misma versión.
- Las diferencias deliberadas son `GENERATED ... AS IDENTITY` para los
  autoincrementos, `SMALLINT` para `revtype`, `VARCHAR` para los enums de las
  sombras Envers, intervalos PostgreSQL, `DROP NOT NULL` y una UUID textual que
  no requiere instalar extensiones en el servidor.
