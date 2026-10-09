-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- Claves públicas aleatorias para la superficie visible (URLs del navegador
-- y enlaces compartibles): el PK numérico deja de ser la referencia externa.
-- El backfill usa (substr(md5(random()::text || clock_timestamp()::text), 1, 8) || '-' || substr(md5(random()::text || clock_timestamp()::text), 9, 4) || '-' || substr(md5(random()::text || clock_timestamp()::text), 13, 4) || '-' || substr(md5(random()::text || clock_timestamp()::text), 17, 4) || '-' || substr(md5(random()::text || clock_timestamp()::text), 21, 12)) de H2 (también en producción: jdbc:h2:file).

ALTER TABLE forum_threads ADD COLUMN public_key VARCHAR(36);
UPDATE forum_threads SET public_key = CAST((substr(md5(random()::text || clock_timestamp()::text), 1, 8) || '-' || substr(md5(random()::text || clock_timestamp()::text), 9, 4) || '-' || substr(md5(random()::text || clock_timestamp()::text), 13, 4) || '-' || substr(md5(random()::text || clock_timestamp()::text), 17, 4) || '-' || substr(md5(random()::text || clock_timestamp()::text), 21, 12)) AS VARCHAR);
ALTER TABLE forum_threads ALTER COLUMN public_key SET NOT NULL;
ALTER TABLE forum_threads ADD CONSTRAINT uq_threads_public_key UNIQUE (public_key);

ALTER TABLE conversations ADD COLUMN public_key VARCHAR(36);
UPDATE conversations SET public_key = CAST((substr(md5(random()::text || clock_timestamp()::text), 1, 8) || '-' || substr(md5(random()::text || clock_timestamp()::text), 9, 4) || '-' || substr(md5(random()::text || clock_timestamp()::text), 13, 4) || '-' || substr(md5(random()::text || clock_timestamp()::text), 17, 4) || '-' || substr(md5(random()::text || clock_timestamp()::text), 21, 12)) AS VARCHAR);
ALTER TABLE conversations ALTER COLUMN public_key SET NOT NULL;
ALTER TABLE conversations ADD CONSTRAINT uq_conversations_public_key UNIQUE (public_key);
