-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- What happens to a reference when the content it points at is deleted.
--
-- Until now these foreign keys had no deletion rule, so removing a message, a
-- thread or a wall post that somebody had reported, bookmarked or polled was
-- refused by the database (the API answered 500). Each rule below states the
-- outcome; the migration itself deletes nothing.
--
--   reports   a complaint outlives its subject: the reference is cleared and
--             the moderation queue renders the report as deleted content, so
--             the review history of the member is not lost
--   polls     the poll of a thread dies with the thread, and its options and
--             votes die with the poll
--   bookmarks a saved thread that no longer exists leaves the member's list

ALTER TABLE reports DROP CONSTRAINT fk_reports_post;
ALTER TABLE reports ADD CONSTRAINT fk_reports_post
    FOREIGN KEY (post_id) REFERENCES posts (id) ON DELETE SET NULL;

ALTER TABLE reports DROP CONSTRAINT fk_reports_wall_post;
ALTER TABLE reports ADD CONSTRAINT fk_reports_wall_post
    FOREIGN KEY (profile_post_id) REFERENCES profile_posts (id) ON DELETE SET NULL;

ALTER TABLE poll_votes DROP CONSTRAINT fk_votes_option;
ALTER TABLE poll_votes ADD CONSTRAINT fk_votes_option
    FOREIGN KEY (option_id) REFERENCES poll_options (id) ON DELETE CASCADE;

ALTER TABLE poll_votes DROP CONSTRAINT fk_votes_poll;
ALTER TABLE poll_votes ADD CONSTRAINT fk_votes_poll
    FOREIGN KEY (poll_id) REFERENCES polls (id) ON DELETE CASCADE;

ALTER TABLE poll_options DROP CONSTRAINT fk_options_poll;
ALTER TABLE poll_options ADD CONSTRAINT fk_options_poll
    FOREIGN KEY (poll_id) REFERENCES polls (id) ON DELETE CASCADE;

ALTER TABLE polls DROP CONSTRAINT fk_polls_thread;
ALTER TABLE polls ADD CONSTRAINT fk_polls_thread
    FOREIGN KEY (thread_id) REFERENCES forum_threads (id) ON DELETE CASCADE;

ALTER TABLE bookmarks DROP CONSTRAINT fk_bookmarks_thread;
ALTER TABLE bookmarks ADD CONSTRAINT fk_bookmarks_thread
    FOREIGN KEY (thread_id) REFERENCES forum_threads (id) ON DELETE CASCADE;
