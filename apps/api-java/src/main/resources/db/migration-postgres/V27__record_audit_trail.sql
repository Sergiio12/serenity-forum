-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- V27 — Pistas de auditoría en cada tabla (ADR 0006).
--
-- Siete columnas por tabla: quién y cuándo creó la fila, quién y cuándo la
-- modificó por última vez, y si está borrada en lógico —por quién y cuándo—.
-- Ningún registro vuelve a salir de la base de datos: el contenido que la
-- comunidad debe dejar de ver se marca con `deleted = true` y deja de cargarse
-- por el filtro de Hibernate, no por un DELETE.
--
-- La migración solo añade columnas e índices y rellena lo que se puede deducir.
-- No elimina tablas ni columnas, no vacía nada y no borra ninguna fila: es
-- reversible y no toca un solo dato existente más allá de los rellenos.
--
-- Los actores (`created_by`, `updated_by`, `deleted_by`) son identificadores de
-- `users(id)` **sin restricción de clave ajena**, a propósito: la pista tiene que
-- seguir siendo legible aunque la cuenta desaparezca, y 132 restricciones no
-- aportan nada que la aplicación no garantice ya. `NULL` significa «escritura del
-- sistema» (semilla, tareas de mantenimiento) o «anterior al registro de
-- auditoría».
--
-- `ADD COLUMN IF NOT EXISTS` en todas: las 29 tablas que ya tienen `created_at`
-- lo conservan tal cual y el resto lo estrena. Son 43 tablas, no las 44 que
-- llegó a haber: `post_likes` se retiró en V8 al migrar los «me gusta» a
-- `post_reactions`.


-- === Contenido del foro ===

ALTER TABLE posts ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE forum_threads ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE forum_threads ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE forum_threads ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE forum_threads ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE forum_threads ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE forum_threads ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE profile_posts ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE profile_posts ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE profile_posts ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE profile_posts ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE profile_posts ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE profile_posts ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE profile_posts ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE profile_post_comments ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE profile_post_comments ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE profile_post_comments ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE profile_post_comments ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE profile_post_comments ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE profile_post_comments ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE profile_post_comments ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE conversation_messages ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE conversation_messages ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE conversation_messages ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE conversation_messages ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE conversation_messages ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE conversation_messages ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE conversation_messages ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE conversations ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE polls ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE polls ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE polls ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE polls ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE polls ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE polls ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE polls ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE poll_options ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE poll_options ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE poll_options ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE poll_options ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE poll_options ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE poll_options ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE poll_options ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE poll_votes ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE poll_votes ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE poll_votes ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE poll_votes ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE poll_votes ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE poll_votes ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE poll_votes ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE mood_entries ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE mood_entries ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE mood_entries ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE mood_entries ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE mood_entries ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE mood_entries ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE mood_entries ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE categories ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE categories ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE categories ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE categories ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE categories ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE categories ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE categories ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE tags ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE tags ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE tags ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE tags ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE tags ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE tags ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE tags ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE thread_prefixes ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE thread_prefixes ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE thread_prefixes ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE thread_prefixes ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE thread_prefixes ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE thread_prefixes ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE thread_prefixes ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE thread_tags ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE thread_tags ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE thread_tags ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE thread_tags ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE thread_tags ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE thread_tags ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE thread_tags ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE trophy_definitions ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE trophy_definitions ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE trophy_definitions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE trophy_definitions ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE trophy_definitions ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE trophy_definitions ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE trophy_definitions ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE user_trophies ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE user_trophies ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE user_trophies ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE user_trophies ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE user_trophies ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE user_trophies ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE user_trophies ADD COLUMN IF NOT EXISTS deleted_by BIGINT;


-- === Moderación y gobierno ===

ALTER TABLE reports ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE member_notes ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE member_notes ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE member_notes ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE member_notes ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE member_notes ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE member_notes ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE member_notes ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE user_warnings ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE user_warnings ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE user_warnings ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE user_warnings ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE user_warnings ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE user_warnings ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE user_warnings ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE bans ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE bans ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE bans ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE bans ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE bans ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE bans ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE bans ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE appeals ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE appeals ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE appeals ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE appeals ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE appeals ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE appeals ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE appeals ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE user_isolations ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE user_isolations ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE user_isolations ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE user_isolations ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE user_isolations ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE user_isolations ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE user_isolations ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE word_filters ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE word_filters ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE word_filters ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE word_filters ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE word_filters ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE word_filters ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE word_filters ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

-- `invite_codes.created_by` guardaba el NOMBRE de usuario de quien creó la
-- invitación (VARCHAR(20) desde V18). Pasa a llamarse `created_by_name` para que
-- `created_by` signifique lo mismo en las 44 tablas: el identificador del autor.
-- El contrato de la API no cambia (`InviteDto.createdBy` sigue siendo el nombre).
ALTER TABLE invite_codes ALTER COLUMN created_by RENAME TO created_by_name;

ALTER TABLE invite_codes ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE invite_codes ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE invite_codes ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE invite_codes ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE invite_codes ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE invite_codes ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE invite_codes ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE user_permissions ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE site_settings ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE site_settings ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE site_settings ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE site_settings ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE site_settings ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE site_settings ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE site_settings ADD COLUMN IF NOT EXISTS deleted_by BIGINT;


-- === Vínculos y preferencias ===

ALTER TABLE bookmarks ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE bookmarks ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE bookmarks ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE bookmarks ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE bookmarks ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE bookmarks ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE bookmarks ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE thread_watches ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE thread_watches ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE thread_watches ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE thread_watches ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE thread_watches ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE thread_watches ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE thread_watches ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE user_follows ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE user_follows ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE user_follows ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE user_follows ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE user_follows ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE user_follows ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE user_follows ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE user_ignores ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE user_ignores ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE user_ignores ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE user_ignores ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE user_ignores ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE user_ignores ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE user_ignores ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE post_reactions ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE post_reactions ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE post_reactions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE post_reactions ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE post_reactions ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE post_reactions ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE post_reactions ADD COLUMN IF NOT EXISTS deleted_by BIGINT;


ALTER TABLE profile_post_likes ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE profile_post_likes ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE profile_post_likes ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE profile_post_likes ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE profile_post_likes ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE profile_post_likes ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE profile_post_likes ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE profile_post_comment_likes ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE profile_post_comment_likes ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE profile_post_comment_likes ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE profile_post_comment_likes ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE profile_post_comment_likes ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE profile_post_comment_likes ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE profile_post_comment_likes ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE conversation_participants ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE conversation_participants ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE conversation_participants ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE conversation_participants ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE conversation_participants ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE conversation_participants ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE conversation_participants ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE forum_visits ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE forum_visits ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE forum_visits ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE forum_visits ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE forum_visits ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE forum_visits ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE forum_visits ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS deleted_by BIGINT;


-- === Registros append-only y técnicos ===

ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE moderation_log ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE moderation_log ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE moderation_log ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE moderation_log ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE moderation_log ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE moderation_log ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE moderation_log ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE system_logs ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE system_logs ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE system_logs ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE system_logs ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE system_logs ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE system_logs ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE system_logs ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE post_edit_history ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE post_edit_history ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE post_edit_history ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE post_edit_history ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE post_edit_history ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE post_edit_history ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE post_edit_history ADD COLUMN IF NOT EXISTS deleted_by BIGINT;

ALTER TABLE user_login_ips ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE user_login_ips ADD COLUMN IF NOT EXISTS created_by BIGINT;
ALTER TABLE user_login_ips ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE user_login_ips ADD COLUMN IF NOT EXISTS updated_by BIGINT;
ALTER TABLE user_login_ips ADD COLUMN IF NOT EXISTS deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE user_login_ips ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE user_login_ips ADD COLUMN IF NOT EXISTS deleted_by BIGINT;


-- === Relleno: la fecha de alta que ya existía con otro nombre ===
-- Catorce tablas guardaban su instante en una columna propia; se copia a
-- `created_at` para que la pista sea uniforme. Las que no tenían ninguna
-- (categories, tags, thread_prefixes, trophy_definitions, poll_options,
-- site_settings, thread_tags, user_permissions, user_settings) se quedan con el
-- instante de la migración: su contenido es anterior al registro de auditoría y
-- así consta (`created_by IS NULL`).

UPDATE conversation_participants SET created_at = joined_at WHERE joined_at IS NOT NULL AND created_at <> joined_at;
UPDATE forum_visits SET created_at = visited_at WHERE visited_at IS NOT NULL AND created_at <> visited_at;
UPDATE poll_votes SET created_at = voted_at WHERE voted_at IS NOT NULL AND created_at <> voted_at;
UPDATE post_edit_history SET created_at = edited_at WHERE edited_at IS NOT NULL AND created_at <> edited_at;
UPDATE user_login_ips SET created_at = used_at WHERE used_at IS NOT NULL AND created_at <> used_at;
UPDATE user_trophies SET created_at = awarded_at WHERE awarded_at IS NOT NULL AND created_at <> awarded_at;

-- === Relleno: el autor que ya constaba en la fila ===
-- Donde la tabla guardaba quién la escribió, ese identificador pasa a ser el
-- autor de alta. Los contadores y las columnas de negocio no se tocan.

UPDATE appeals SET created_by = user_id WHERE created_by IS NULL;
UPDATE bans SET created_by = issued_by_id WHERE created_by IS NULL;
UPDATE bookmarks SET created_by = user_id WHERE created_by IS NULL;
UPDATE conversation_messages SET created_by = author_id WHERE created_by IS NULL;
UPDATE conversation_participants SET created_by = user_id WHERE created_by IS NULL;
UPDATE conversations SET created_by = created_by_id WHERE created_by IS NULL;
UPDATE forum_threads SET created_by = author_id WHERE created_by IS NULL;
UPDATE forum_visits SET created_by = user_id WHERE created_by IS NULL;
UPDATE invite_codes SET created_by = created_by WHERE created_by IS NULL;
UPDATE member_notes SET created_by = author_id WHERE created_by IS NULL;
UPDATE moderation_log SET created_by = moderator_id WHERE created_by IS NULL;
UPDATE mood_entries SET created_by = user_id WHERE created_by IS NULL;
UPDATE notifications SET created_by = actor_id WHERE created_by IS NULL;
UPDATE poll_votes SET created_by = user_id WHERE created_by IS NULL;
UPDATE post_edit_history SET created_by = editor_id WHERE created_by IS NULL;
UPDATE post_reactions SET created_by = user_id WHERE created_by IS NULL;
UPDATE posts SET created_by = author_id WHERE created_by IS NULL;
UPDATE profile_post_comment_likes SET created_by = user_id WHERE created_by IS NULL;
UPDATE profile_post_comments SET created_by = author_id WHERE created_by IS NULL;
UPDATE profile_post_likes SET created_by = user_id WHERE created_by IS NULL;
UPDATE profile_posts SET created_by = author_id WHERE created_by IS NULL;
UPDATE reports SET created_by = reporter_id WHERE created_by IS NULL;
UPDATE thread_watches SET created_by = user_id WHERE created_by IS NULL;
UPDATE user_follows SET created_by = follower_id WHERE created_by IS NULL;
UPDATE user_ignores SET created_by = ignorer_id WHERE created_by IS NULL;
UPDATE user_isolations SET created_by = issued_by_id WHERE created_by IS NULL;
UPDATE user_permissions SET created_by = user_id WHERE created_by IS NULL;
UPDATE user_settings SET created_by = user_id WHERE created_by IS NULL;
UPDATE user_trophies SET created_by = user_id WHERE created_by IS NULL;
UPDATE user_warnings SET created_by = issued_by_id WHERE created_by IS NULL;

-- Una excepción: la invitación ya decía quién la creó, pero por nombre. Se
-- resuelve a identificador contra `users`; si el nombre no corresponde a ninguna
-- cuenta (no debería), el autor de alta queda en NULL y el nombre sigue ahí.
UPDATE invite_codes SET created_by = (SELECT u.id FROM users u WHERE u.username = invite_codes.created_by_name)
    WHERE created_by IS NULL;

-- === Relleno: las bajas lógicas que ya existían ===
-- `users` estrenó la tumba en V15 con `deleted_at`; `forum_threads` nació en V1
-- con `deleted`. Las dos mitades se completan para que la pista sea la misma en
-- todo el esquema: la cuenta borrada queda marcada y el hilo borrado conserva su
-- marca. `deleted_by` y `deleted_at` de los hilos borrados antes de esta
-- migración no se pueden deducir de la fila y se quedan en NULL: la pista no
-- inventa fechas. Quién y cuándo consta en `moderation_log` como DELETE_THREAD,
-- y la consola los enseña como «anterior al registro».
UPDATE users SET deleted = TRUE WHERE deleted_at IS NOT NULL AND deleted = FALSE;
UPDATE users SET deleted = FALSE WHERE deleted_at IS NULL AND deleted = TRUE;

-- === Índices para las secciones de administración ===
-- Solo en las tablas con volumen: la consola lista lo borrado paginado y por
-- fecha. En el resto, el filtro `deleted = false` se resuelve con los índices
-- que ya existen (casi ninguna fila está borrada, así que no selecciona).
CREATE INDEX IF NOT EXISTS idx_posts_deleted ON posts (deleted, deleted_at);
CREATE INDEX IF NOT EXISTS idx_threads_deleted ON forum_threads (deleted, deleted_at);
CREATE INDEX IF NOT EXISTS idx_profile_posts_deleted ON profile_posts (deleted, deleted_at);
CREATE INDEX IF NOT EXISTS idx_profile_comments_deleted ON profile_post_comments (deleted, deleted_at);
CREATE INDEX IF NOT EXISTS idx_conversation_messages_deleted ON conversation_messages (deleted, deleted_at);
CREATE INDEX IF NOT EXISTS idx_reports_deleted ON reports (deleted, deleted_at);
CREATE INDEX IF NOT EXISTS idx_notifications_deleted ON notifications (deleted, deleted_at);
CREATE INDEX IF NOT EXISTS idx_users_deleted ON users (deleted, deleted_at);
