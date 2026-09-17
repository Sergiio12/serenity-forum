-- Claves públicas también para los mensajes: las acciones de la página del
-- hilo (reaccionar, editar, borrar, mejor respuesta) dejan de exponer el PK.
ALTER TABLE posts ADD COLUMN public_key VARCHAR(36);
UPDATE posts SET public_key = CAST(RANDOM_UUID() AS VARCHAR);
ALTER TABLE posts ALTER COLUMN public_key SET NOT NULL;
ALTER TABLE posts ADD CONSTRAINT uq_posts_public_key UNIQUE (public_key);
