-- Profile avatars are sanitized to a generated JPEG key in local storage.
ALTER TABLE users ADD COLUMN avatar_key VARCHAR(80);
