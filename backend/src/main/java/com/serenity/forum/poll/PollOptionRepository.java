package com.serenity.forum.poll;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

/**
 * Persistence access for {@link PollOption} entities.
 */
public interface PollOptionRepository extends JpaRepository<PollOption, Long> {

    /**
     * Lists the options of a poll in their declared order.
     */
    List<PollOption> findByPollIdOrderByPositionAsc(Long pollId);
}
