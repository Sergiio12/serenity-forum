-- Wall posts join the report queue, and stale login addresses age out.

ALTER TABLE reports ALTER COLUMN post_id SET NULL;
ALTER TABLE reports ADD COLUMN profile_post_id BIGINT;
ALTER TABLE reports ADD CONSTRAINT fk_reports_wall_post
    FOREIGN KEY (profile_post_id) REFERENCES profile_posts (id);
CREATE INDEX idx_reports_profile_post ON reports (profile_post_id);

-- The related-accounts view only needs the last 90 days of access history.
DELETE FROM user_login_ips WHERE used_at < DATEADD('DAY', -90, CURRENT_TIMESTAMP);
