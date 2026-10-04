-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- Claves públicas también para los mensajes: las acciones de la página del
-- hilo (reaccionar, editar, borrar, mejor respuesta) dejan de exponer el PK.
ALTER TABLE posts ADD COLUMN public_key VARCHAR(36);
UPDATE posts SET public_key = CAST((substr(md5(random()::text || clock_timestamp()::text), 1, 8) || '-' || substr(md5(random()::text || clock_timestamp()::text), 9, 4) || '-' || substr(md5(random()::text || clock_timestamp()::text), 13, 4) || '-' || substr(md5(random()::text || clock_timestamp()::text), 17, 4) || '-' || substr(md5(random()::text || clock_timestamp()::text), 21, 12)) AS VARCHAR);
ALTER TABLE posts ALTER COLUMN public_key SET NOT NULL;
ALTER TABLE posts ADD CONSTRAINT uq_posts_public_key UNIQUE (public_key);
