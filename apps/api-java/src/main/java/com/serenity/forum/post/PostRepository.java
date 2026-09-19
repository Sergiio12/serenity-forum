package com.serenity.forum.post;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.repository.query.Param;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.time.Instant;
import java.util.Optional;

/**
 * Persistence access for {@link Post} entities.
 */
public interface PostRepository extends JpaRepository<Post, Long> {

    /** Lookup by the public identifier shown in URLs. */
    Optional<Post> findByPublicKey(String publicKey);

    /** Messages of visible threads: the totals ignore soft-deleted discussions. */
    @org.springframework.data.jpa.repository.Query("select count(p) from Post p where p.thread.deleted = false")
    long countByThreadNotDeleted();

    /**
     * Lists the messages of a thread in chronological order.
     */
    @Query("SELECT p FROM Post p WHERE p.thread.id = :threadId "
            + "ORDER BY p.pinned DESC, p.createdAt ASC")
    Page<Post> findPageByThreadId(@Param("threadId") Long threadId, Pageable pageable);

    /**
     * Same page for a regular viewer: the quarantine of other members stays
     * out; the reader sees the thread without those messages until approval.
     */
    @Query("SELECT p FROM Post p WHERE p.thread.id = :threadId "
            + "AND (p.quarantined = false OR p.author.id = :viewerId) "
            + "ORDER BY p.pinned DESC, p.createdAt ASC")
    Page<Post> findVisiblePageByThreadId(@Param("threadId") Long threadId, @Param("viewerId") Long viewerId,
            Pageable pageable);

    /**
     * The opening message of a thread, used by the RSS feed excerpt.
     */
    java.util.Optional<Post> findFirstByThreadIdOrderByCreatedAtAsc(Long threadId);

    /**
     * Every visible message of a thread, for the staff actions that hide or bring
     * back the thread with everything inside it.
     */
    List<Post> findByThreadId(Long threadId);

    /**
     * The messages that left with a thread, at the exact instant it was hidden.
     * Native on purpose: the visibility filter of the entity closes the door to
     * deleted rows, and a restore has to walk through it.
     */
    @Query(value = "select * from posts where thread_id = :threadId and deleted_at = :moment",
            nativeQuery = true)
    List<Post> findDeletedWithThreadAt(@Param("threadId") Long threadId, @Param("moment") Instant moment);

    /**
     * Authors of the messages that left with a thread, as identifiers: the
     * counters of the profile are recalculated for them and nothing else.
     */
    @Query(value = "select distinct author_id from posts where thread_id = :threadId "
            + "and deleted_at = :moment", nativeQuery = true)
    List<Long> findAuthorIdsDeletedWithThreadAt(@Param("threadId") Long threadId,
            @Param("moment") Instant moment);

    /**
     * Likes of the visible messages of an author, to recalculate the denormalized
     * counter of the profile instead of adding and subtracting deltas.
     */
    @Query("select coalesce(sum(p.likeCount), 0) from Post p where p.author.id = :authorId")
    long sumLikeCountByAuthorId(@Param("authorId") Long authorId);

    /**
     * Loads a message together with its thread and author for rendering.
     */
    @Query("select p from Post p join fetch p.thread join fetch p.author where p.id = :id")
    Optional<Post> findWithRelationsById(Long id);

    /**
     * Global feed of the latest messages, used by the "what's new" page.
     */
    @Query(value = "select p from Post p join fetch p.thread join fetch p.author "
            + "where p.thread.deleted = false and p.quarantined = false order by p.createdAt desc",
            countQuery = "select count(p.id) from Post p where p.thread.deleted = false and p.quarantined = false")
    Page<Post> findLatest(Pageable pageable);

    /**
     * All visible messages of one author, newest first ("find all content").
     * Messages still held in the quarantine and messages of a deleted thread
     * stay out, exactly as in every other public listing.
     */
    Page<Post> findByAuthorIdAndThreadDeletedFalseAndQuarantinedFalseOrderByCreatedAtDesc(Long authorId,
            Pageable pageable);

    /**
     * Finds the latest visible messages written by a member.
     */
    List<Post> findTop5ByAuthorIdAndThreadDeletedFalseAndQuarantinedFalseOrderByCreatedAtDesc(Long authorId);

    /**
     * Counts the messages of a thread.
     */
    long countByThreadId(Long threadId);

    /**
     * Counts the messages written by a member.
     */
    long countByAuthorId(Long authorId);

    /**
     * Searches messages by content, case insensitive.
     */
    @Query(value = "select p from Post p join fetch p.thread join fetch p.author "
            + "where p.thread.deleted = false and p.quarantined = false and lower(p.content) like lower(:pattern)",
            countQuery = "select count(p.id) from Post p where p.thread.deleted = false "
                    + "and p.quarantined = false and lower(p.content) like lower(:pattern)")
    Page<Post> searchByContent(String pattern, Pageable pageable);

    /**
     * Searches messages by content restricted to one author: the keyword search
     * scoped to the content of a member.
     */
    @Query(value = "select p from Post p join fetch p.thread join fetch p.author "
            + "where p.thread.deleted = false and p.quarantined = false and p.author.id = :authorId "
            + "and lower(p.content) like lower(:pattern)",
            countQuery = "select count(p.id) from Post p where p.thread.deleted = false "
                    + "and p.quarantined = false and p.author.id = :authorId "
                    + "and lower(p.content) like lower(:pattern)")
    Page<Post> searchByContentAndAuthor(String pattern, Long authorId, Pageable pageable);

    /** Quarantined messages waiting for the staff, oldest first. */
    List<Post> findByQuarantinedTrueOrderByCreatedAtAsc();

    /** Count of quarantined messages, for the moderation counters. */
    long countByQuarantinedTrue();
}
