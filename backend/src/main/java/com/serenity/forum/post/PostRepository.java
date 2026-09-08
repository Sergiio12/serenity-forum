package com.serenity.forum.post;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;

/**
 * Persistence access for {@link Post} entities.
 */
public interface PostRepository extends JpaRepository<Post, Long> {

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

    @Query("SELECT p FROM Post p WHERE p.thread.id = :threadId "
            + "ORDER BY p.pinned DESC, p.createdAt ASC")
    List<Post> listByThreadId(@Param("threadId") Long threadId, Pageable pageable);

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

    /** All visible messages of one author, newest first ("find all content"). */
    Page<Post> findByAuthorIdOrderByCreatedAtDesc(Long authorId, Pageable pageable);

    /**
     * Finds the latest messages written by a member.
     */
    List<Post> findTop5ByAuthorIdAndThreadDeletedFalseOrderByCreatedAtDesc(Long authorId);

    /**
     * Counts the messages of a thread.
     */
    long countByThreadId(Long threadId);

    /**
     * Deletes every message of a thread, used when the thread is removed.
     */
    @Modifying
    @Query("delete from Post p where p.thread.id = :threadId")
    void deleteByThreadId(Long threadId);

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

    /** Quarantined messages waiting for the staff, oldest first. */
    List<Post> findByQuarantinedTrueOrderByCreatedAtAsc();

    /** Count of quarantined messages, for the moderation counters. */
    long countByQuarantinedTrue();
}
