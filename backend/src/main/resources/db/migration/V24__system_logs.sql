-- System log: detection and persistence of errors and anomalies of the
-- platform. Written by the API layer (unexpected errors, security
-- rejections) and reviewed by the administration.
CREATE TABLE system_logs (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  level VARCHAR(10) NOT NULL,
  source VARCHAR(40) NOT NULL,
  message VARCHAR(500) NOT NULL,
  detail VARCHAR(4000),
  username VARCHAR(20),
  path VARCHAR(300),
  http_method VARCHAR(10),
  http_status INT,
  resolved BOOLEAN NOT NULL DEFAULT FALSE,
  resolved_by VARCHAR(20),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT ck_system_logs_level CHECK (level IN ('INFO', 'WARN', 'ERROR'))
);
CREATE INDEX idx_system_logs_created ON system_logs (created_at DESC);
CREATE INDEX idx_system_logs_level ON system_logs (level, created_at DESC);
