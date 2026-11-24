package com.serenity.forum.safety;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import jakarta.persistence.LockModeType;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

/**
 * Persistence of the safety queue.
 */
public interface SafetySignalRepository extends JpaRepository<SafetySignal, Long> {

    Optional<SafetySignal> findByPublicKey(String publicKey);

    /** Lock before checking OPEN, so concurrent reviewers cannot both write a verdict. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from SafetySignal s where s.publicKey = :key")
    Optional<SafetySignal> findByPublicKeyForReview(@Param("key") String publicKey);

    /**
     * The queue: open first, the strongest first, the newest first. Two
     * queries rather than one with «:status is null or …»: PostgreSQL cannot
     * type an untyped null parameter and would refuse the single form.
     */
    @Query(value = "select s from SafetySignal s join fetch s.user left join fetch s.reporter "
            + "left join fetch s.reviewedBy "
            + "order by case when s.status = com.serenity.forum.safety.SafetySignalStatus.OPEN then 0 else 1 end, "
            + "case when s.severity = com.serenity.forum.safety.SafetySeverity.HIGH then 0 else 1 end, "
            + "s.createdAt desc",
            countQuery = "select count(s) from SafetySignal s")
    Page<SafetySignal> queue(Pageable pageable);

    /** Same order, narrowed to one status. */
    @Query(value = "select s from SafetySignal s join fetch s.user left join fetch s.reporter "
            + "left join fetch s.reviewedBy where s.status = :status "
            + "order by case when s.severity = com.serenity.forum.safety.SafetySeverity.HIGH then 0 else 1 end, "
            + "s.createdAt desc",
            countQuery = "select count(s) from SafetySignal s where s.status = :status")
    Page<SafetySignal> queue(@Param("status") SafetySignalStatus status, Pageable pageable);

    long countByStatus(SafetySignalStatus status);

    /** The terms and the outcome of every signal kept, for the per-term review metrics. */
    @Query("select new com.serenity.forum.safety.SafetyTermOutcome(s.matchedTerms, s.outcome) "
            + "from SafetySignal s where s.matchedTerms is not null")
    List<SafetyTermOutcome> termOutcomes();

    long countByStatusAndSeverity(SafetySignalStatus status, SafetySeverity severity);

    /** Avoids a second open signal for the same message. */
    boolean existsByPostIdAndStatus(Long postId, SafetySignalStatus status);

    boolean existsByProfilePostIdAndProfileCommentIdIsNullAndStatus(Long profilePostId, SafetySignalStatus status);

    boolean existsByProfileCommentIdAndStatus(Long profileCommentId, SafetySignalStatus status);

    /** Whether the member already has something waiting: used to not page the team twice. */
    boolean existsByUserIdAndStatus(Long userId, SafetySignalStatus status);

    /** Recent history of one member, for the context panel of the team. */
    List<SafetySignal> findTop20ByUserIdOrderByCreatedAtDesc(Long userId);

    /**
     * Retention: reviewed signals older than the cutoff leave the table. A
     * record that somebody once tripped a risk lexicon is sensitive, and the
     * decision it supported has already been written to the moderation log.
     */
    @Transactional
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("delete from SafetySignal s where s.status = com.serenity.forum.safety.SafetySignalStatus.REVIEWED "
            + "and s.reviewedAt < :cutoff")
    int purgeReviewedBefore(@Param("cutoff") Instant cutoff);

    /** The right to erasure: everything about the member, open or not. */
    @Transactional
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("delete from SafetySignal s where s.user.id = :userId")
    int deleteAllOfUser(@Param("userId") Long userId);
}
