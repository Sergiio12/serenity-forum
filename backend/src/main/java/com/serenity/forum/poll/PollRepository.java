package com.serenity.forum.poll;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

/**
 * Persistence access for {@link Poll} entities.
 */
public interface PollRepository extends JpaRepository<Poll, Long> {

    /**
     * Loads the poll attached to a thread, if any.
     */
    Optional<Poll> findByThreadId(Long threadId);
}
