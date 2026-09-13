-- Private staff notes about a member: shared knowledge for the team,
-- invisible to the member themselves and to everyone outside the staff.
CREATE TABLE member_notes (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  author_id BIGINT NOT NULL,
  note VARCHAR(1000) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_member_notes_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_member_notes_author FOREIGN KEY (author_id) REFERENCES users (id)
);
CREATE INDEX idx_member_notes_user ON member_notes (user_id, created_at DESC);
