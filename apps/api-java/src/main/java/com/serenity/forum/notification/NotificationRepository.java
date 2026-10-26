package com.serenity.forum.notification;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;

/**
 * Persistence access for {@link Notification} entities.
 */
public interface NotificationRepository extends JpaRepository<Notification, Long> {

    /**
     * Lists the notifications of a member, newest first, with the actor of
     * each loaded: the bell renders a page from one read, not one per actor.
     */
    @Query(value = "select n from Notification n left join fetch n.actor where n.recipient.username = :username "
            + "order by n.createdAt desc",
            countQuery = "select count(n) from Notification n where n.recipient.username = :username")
    Page<Notification> pageFor(@Param("username") String username, Pageable pageable);

    /**
     * Lists only the notifications a member has not read yet, newest first; same fetch.
     */
    @Query(value = "select n from Notification n left join fetch n.actor where n.recipient.username = :username "
            + "and n.readAt is null order by n.createdAt desc",
            countQuery = "select count(n) from Notification n where n.recipient.username = :username "
                    + "and n.readAt is null")
    Page<Notification> pageUnreadFor(@Param("username") String username, Pageable pageable);

    /**
     * Counts the unread notifications of a member.
     */
    long countByRecipientUsernameAndReadAtIsNull(String username);

    /** Whether this actor already rang this bell about this object (S-78). */
    boolean existsByRecipientIdAndActorIdAndTypeAndPostId(Long recipientId, Long actorId, NotificationType type,
            Long postId);

    /** Same, for events without a message behind them (a follow). */
    boolean existsByRecipientIdAndActorIdAndTypeAndPostIdIsNull(Long recipientId, Long actorId,
            NotificationType type);

    /** Same, limited to a recent window (likes on a wall, which carry no message id). */
    boolean existsByRecipientIdAndActorIdAndTypeAndPostIdIsNullAndCreatedAtAfter(Long recipientId, Long actorId,
            NotificationType type, Instant since);

    /**
     * Marks every notification of a member as read.
     */
    @Modifying
    @Query("update Notification n set n.readAt = :now "
            + "where n.recipient.id = :userId and n.readAt is null")
    void markAllAsRead(@Param("userId") Long userId, @Param("now") Instant now);
}
