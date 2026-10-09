-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- Claves públicas también para el muro de perfiles: las acciones
-- (editar, comentar, me gusta) dejan de exponer el PK en la API.
ALTER TABLE profile_posts ADD COLUMN public_key VARCHAR(36);
UPDATE profile_posts SET public_key = CAST((substr(md5(random()::text || clock_timestamp()::text), 1, 8) || '-' || substr(md5(random()::text || clock_timestamp()::text), 9, 4) || '-' || substr(md5(random()::text || clock_timestamp()::text), 13, 4) || '-' || substr(md5(random()::text || clock_timestamp()::text), 17, 4) || '-' || substr(md5(random()::text || clock_timestamp()::text), 21, 12)) AS VARCHAR);
ALTER TABLE profile_posts ALTER COLUMN public_key SET NOT NULL;
ALTER TABLE profile_posts ADD CONSTRAINT uq_profile_posts_public_key UNIQUE (public_key);

ALTER TABLE profile_post_comments ADD COLUMN public_key VARCHAR(36);
UPDATE profile_post_comments SET public_key = CAST((substr(md5(random()::text || clock_timestamp()::text), 1, 8) || '-' || substr(md5(random()::text || clock_timestamp()::text), 9, 4) || '-' || substr(md5(random()::text || clock_timestamp()::text), 13, 4) || '-' || substr(md5(random()::text || clock_timestamp()::text), 17, 4) || '-' || substr(md5(random()::text || clock_timestamp()::text), 21, 12)) AS VARCHAR);
ALTER TABLE profile_post_comments ALTER COLUMN public_key SET NOT NULL;
ALTER TABLE profile_post_comments ADD CONSTRAINT uq_profile_post_comments_public_key UNIQUE (public_key);
