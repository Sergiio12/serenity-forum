-- Community engagement and safety: sensitive-content warnings, anti-spam
-- quarantine, TOTP second factor, login address history and per-forum
-- read tracking (unread nodes).
ALTER TABLE posts ADD COLUMN sensitive_content BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE posts ADD COLUMN quarantined BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN totp_secret VARCHAR(64);
ALTER TABLE users ADD COLUMN totp_enabled BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE user_login_ips (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(20) NOT NULL,
  ip VARCHAR(45) NOT NULL,
  used_at TIMESTAMP NOT NULL
);
CREATE INDEX idx_login_ips_username ON user_login_ips (username);
CREATE INDEX idx_login_ips_ip ON user_login_ips (ip);

CREATE TABLE forum_visits (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  category_slug VARCHAR(60) NOT NULL,
  visited_at TIMESTAMP NOT NULL,
  CONSTRAINT uq_forum_visit UNIQUE (user_id, category_slug)
);
CREATE INDEX idx_forum_visits_user ON forum_visits (user_id);
