-- Automoderation rules configured by the administration. A filter inspects
-- every new message before it reaches the community: it either holds it in
-- the quarantine queue for the staff or refuses to publish it. Patterns are
-- stored lowercased so the unique index is meaningful.
CREATE TABLE word_filters (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  pattern VARCHAR(80) NOT NULL,
  action VARCHAR(12) NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  hits BIGINT NOT NULL DEFAULT 0,
  created_by BIGINT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT ck_word_filters_action CHECK (action IN ('QUARANTINE', 'BLOCK')),
  CONSTRAINT fk_word_filters_author FOREIGN KEY (created_by) REFERENCES users (id)
);
CREATE UNIQUE INDEX uq_word_filters_pattern ON word_filters (pattern);
CREATE INDEX idx_word_filters_enabled ON word_filters (enabled);
