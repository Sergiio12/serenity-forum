-- Claves públicas aleatorias para la superficie visible (URLs del navegador
-- y enlaces compartibles): el PK numérico deja de ser la referencia externa.
-- El backfill usa RANDOM_UUID() de H2 (también en producción: jdbc:h2:file).

ALTER TABLE forum_threads ADD COLUMN public_key VARCHAR(36);
UPDATE forum_threads SET public_key = CAST(RANDOM_UUID() AS VARCHAR);
ALTER TABLE forum_threads ALTER COLUMN public_key SET NOT NULL;
ALTER TABLE forum_threads ADD CONSTRAINT uq_threads_public_key UNIQUE (public_key);

ALTER TABLE conversations ADD COLUMN public_key VARCHAR(36);
UPDATE conversations SET public_key = CAST(RANDOM_UUID() AS VARCHAR);
ALTER TABLE conversations ALTER COLUMN public_key SET NOT NULL;
ALTER TABLE conversations ADD CONSTRAINT uq_conversations_public_key UNIQUE (public_key);
