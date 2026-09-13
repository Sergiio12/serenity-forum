package com.serenity.forum.poll;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

/**
 * Persistence access for {@link PollVote} entities.
 */
public interface PollVoteRepository extends JpaRepository<PollVote, Long> {

    /**
     * Loads the current vote of a member over a poll, if any.
     */
    Optional<PollVote> findByPollIdAndUserId(Long pollId, Long userId);

    /**
     * Counts every vote cast on a poll.
     */
    long countByPollId(Long pollId);

    /**
     * Counts the votes of one option.
     */
    long countByOptionId(Long optionId);
}
