-- Session integrity: the token version invalidates every issued session when
-- it changes (password change), and the last IP powers the staff-only
-- "possibly related accounts" investigation.
ALTER TABLE users ADD COLUMN token_version INT NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN last_ip VARCHAR(45);
