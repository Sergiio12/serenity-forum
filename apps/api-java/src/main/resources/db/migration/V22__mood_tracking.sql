-- Daily mood check-ins: a private wellbeing journal per member (F3 of the
-- roadmap). One row per member and day, scale 1-5, optional note.
CREATE TABLE mood_entries (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  entry_date DATE NOT NULL,
  mood INT NOT NULL,
  note VARCHAR(500),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_mood_user_date UNIQUE (user_id, entry_date),
  CONSTRAINT ck_mood_scale CHECK (mood BETWEEN 1 AND 5)
);
CREATE INDEX idx_mood_user_date ON mood_entries (user_id, entry_date DESC);
