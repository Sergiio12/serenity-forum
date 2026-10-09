-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- Profile avatars are sanitized to a generated JPEG key in local storage.
ALTER TABLE users ADD COLUMN avatar_key VARCHAR(80);
