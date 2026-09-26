-- Diario de eventos unificado (observabilidad v2): todas las señales de la
-- plataforma bajo un mismo sobre (audit, system y los que vengan), con la IP
-- del cliente y el identificador de correlación de la petición para unir todo
-- lo que se disparó junto.
CREATE TABLE event_journal (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  level VARCHAR(10) NOT NULL,
  channel VARCHAR(24) NOT NULL,
  actor VARCHAR(20),
  ip VARCHAR(45),
  correlation_id VARCHAR(36),
  action VARCHAR(60) NOT NULL,
  detail VARCHAR(4000),
  CONSTRAINT ck_event_journal_level CHECK (level IN ('INFO', 'WARN', 'ERROR'))
);
CREATE INDEX idx_event_journal_created ON event_journal (created_at DESC, id DESC);
CREATE INDEX idx_event_journal_channel ON event_journal (channel, created_at DESC);
CREATE INDEX idx_event_journal_actor ON event_journal (actor, created_at DESC);
CREATE INDEX idx_event_journal_correlation ON event_journal (correlation_id);
