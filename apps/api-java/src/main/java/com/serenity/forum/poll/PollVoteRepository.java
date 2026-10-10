package com.serenity.forum.poll;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

/**
 * Persistence access for {@link PollVote} entities.
 */
public interface PollVoteRepository extends JpaRepository<PollVote, Long> {

    /**
     * Loads the current vote of a member over a poll, if any.
     */
    Optional<PollVote> findByPollIdAndUserId(Long pollId, Long userId);

    /** Every vote of one member, newest first, with poll, option and thread loaded (data export). */
    @Query("select v from PollVote v join fetch v.poll p join fetch v.option join fetch p.thread "
            + "where v.user.id = :userId order by v.votedAt desc")
    List<PollVote> findByUserIdForExport(@Param("userId") Long userId, Pageable pageable);

    /**
     * Tally of a poll in one statement: one {@code [optionId, votes]} row per
     * option that has at least one vote; the total is their sum. Rendering a
     * poll used to count each option apart and the whole poll once more, one
     * statement per option on every read of its thread.
     */
    @Query("select v.option.id, count(v.id) from PollVote v where v.poll.id = :pollId group by v.option.id")
    List<Object[]> tallyByPollId(@Param("pollId") Long pollId);
}
