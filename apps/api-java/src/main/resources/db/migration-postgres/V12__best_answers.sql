-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- Best answer marking (Discourse "solved"): the thread author or the staff
-- pick the reply that resolved the question.

ALTER TABLE forum_threads ADD COLUMN best_answer_post_id BIGINT;
ALTER TABLE forum_threads ADD CONSTRAINT fk_threads_best_answer
    FOREIGN KEY (best_answer_post_id) REFERENCES posts (id);
