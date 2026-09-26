-- Claves públicas también para el muro de perfiles: las acciones
-- (editar, comentar, me gusta) dejan de exponer el PK en la API.
ALTER TABLE profile_posts ADD COLUMN public_key VARCHAR(36);
UPDATE profile_posts SET public_key = CAST(RANDOM_UUID() AS VARCHAR);
ALTER TABLE profile_posts ALTER COLUMN public_key SET NOT NULL;
ALTER TABLE profile_posts ADD CONSTRAINT uq_profile_posts_public_key UNIQUE (public_key);

ALTER TABLE profile_post_comments ADD COLUMN public_key VARCHAR(36);
UPDATE profile_post_comments SET public_key = CAST(RANDOM_UUID() AS VARCHAR);
ALTER TABLE profile_post_comments ALTER COLUMN public_key SET NOT NULL;
ALTER TABLE profile_post_comments ADD CONSTRAINT uq_profile_post_comments_public_key UNIQUE (public_key);
