package com.serenity.forum.post;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

/**
 * Persistence access for {@link PostReaction} rows.
 */
public interface PostReactionRepository extends JpaRepository<PostReaction, Long> {

    /**
     * Finds the reaction of a member on one message.
     */
    Optional<PostReaction> findByPostIdAndUserId(Long postId, Long userId);

    /** Reactions one member gave, newest first, with post and thread loaded (data export). */
    @Query("select r from PostReaction r join fetch r.post p join fetch p.thread "
            + "where r.user.id = :userId order by r.createdAt desc")
    List<PostReaction> findByUserIdForExport(@Param("userId") Long userId, Pageable pageable);

    /**
     * Removes the reaction of a member on one message.
     */
    @Modifying
    @Query("delete from PostReaction r where r.post.id = :postId and r.user.id = :userId")
    void deleteByPostIdAndUserId(@Param("postId") Long postId, @Param("userId") Long userId);

    /**
     * Removes every reaction received by a message, used when the message is removed.
     */
    @Modifying
    @Query("delete from PostReaction r where r.post.id = :postId")
    void deleteByPostId(@Param("postId") Long postId);

    /**
     * Removes every reaction received by the messages of a thread, used on thread removal.
     */
    @Modifying
    @Query("delete from PostReaction r where r.post.thread.id = :threadId")
    void deleteByThreadId(@Param("threadId") Long threadId);

    /**
     * Loads every reaction of the given messages, used to render whole pages.
     */
    List<PostReaction> findByPostIdIn(Collection<Long> postIds);

    /** The latest reactions of one message with their members, for the «who reacted» list. */
    @Query("select r from PostReaction r join fetch r.user where r.post.id = :postId order by r.createdAt desc")
    List<PostReaction> findLatestByPostId(@Param("postId") Long postId, Pageable pageable);

    /** How many reactions a message received. */
    long countByPostId(Long postId);

    /**
     * Reactions received by authors during the current month, restricted to
     * messages the public can still read.
     */
    @Query("select p.author.id, count(r.id) from PostReaction r join r.post p "
            + "where r.createdAt >= :from and r.createdAt < :until "
            + "and p.deleted = false and p.quarantined = false and p.thread.deleted = false "
            + "and p.author.deletedAt is null "
            + "group by p.author.id order by count(r.id) desc")
    List<Object[]> findMonthlyReceivedActivity(@Param("from") java.time.Instant from,
            @Param("until") java.time.Instant until, Pageable pageable);

    /** The same reaction aggregation restricted to one published child forum. */
    @Query("select p.author.id, count(r.id) from PostReaction r join r.post p "
            + "where r.createdAt >= :from and r.createdAt < :until "
            + "and p.deleted = false and p.quarantined = false and p.thread.deleted = false "
            + "and p.thread.category.slug = :categorySlug and p.author.deletedAt is null "
            + "group by p.author.id order by count(r.id) desc")
    List<Object[]> findMonthlyReceivedActivityInCategory(@Param("from") java.time.Instant from,
            @Param("until") java.time.Instant until, @Param("categorySlug") String categorySlug,
            Pageable pageable);
}
