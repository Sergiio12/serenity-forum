package com.serenity.forum.mail;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

/**
 * Digest subscriptions. The entity hides deleted rows; the native lookup sees
 * them so a member who comes back revives the same row instead of tripping
 * over the unique constraint.
 */
public interface EmailDigestSubscriptionRepository extends JpaRepository<EmailDigestSubscription, Long> {

    Optional<EmailDigestSubscription> findByUserId(Long userId);

    @Query(value = "select * from email_digest_subscriptions where user_id = :userId", nativeQuery = true)
    Optional<EmailDigestSubscription> findIncludingDeletedByUserId(@Param("userId") Long userId);

    /**
     * Confirmed subscriptions that have not received a digest since {@code before}
     * (or ever), oldest send first so a run cut short by {@code maxPerRun} is
     * fair across weeks.
     */
    @Query("select s from EmailDigestSubscription s join fetch s.user u where s.confirmedAt is not null "
            + "and u.deleted = false and u.banned = false "
            + "and (s.lastSentAt is null or s.lastSentAt < :before) "
            + "order by s.lastSentAt asc nulls first, s.id asc")
    List<EmailDigestSubscription> findDue(@Param("before") Instant before, Pageable limit);

    long countByConfirmedAtIsNotNull();
}
