package com.serenity.forum.post;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.repository.query.Param;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;

import java.util.Collection;
import java.util.List;
import java.time.Instant;
import java.util.Optional;

/**
 * Persistence access for {@link Post} entities.
 */
public interface PostRepository extends JpaRepository<Post, Long>, JpaSpecificationExecutor<Post> {

    /** Lookup by the public identifier shown in URLs. */
    Optional<Post> findByPublicKey(String publicKey);

    /** Messages of visible threads: the totals ignore soft-deleted discussions. */
    @org.springframework.data.jpa.repository.Query("select count(p) from Post p where p.thread.deleted = false")
    long countByThreadNotDeleted();

    /**
     * Lists every message of a thread in reading order, quarantine included.
     * For the staff, who review the quarantine in place.
     */
    @Query(value = "SELECT p FROM Post p JOIN FETCH p.author WHERE p.thread.id = :threadId "
            + "ORDER BY p.pinned DESC, p.createdAt ASC",
            countQuery = "SELECT COUNT(p.id) FROM Post p WHERE p.thread.id = :threadId")
    Page<Post> findPageByThreadId(@Param("threadId") Long threadId, Pageable pageable);

    /**
     * Same page for a regular viewer: the quarantine of other members stays
     * out; the reader sees the thread without those messages until approval.
     * A guest is a regular viewer with no messages of their own —pass a viewer
     * id that matches nobody— and must never get the staff page: the point of
     * holding a first message is that visitors and crawlers do not see it.
     */
    @Query(value = "SELECT p FROM Post p JOIN FETCH p.author WHERE p.thread.id = :threadId "
            + "AND (p.quarantined = false OR p.author.id = :viewerId) "
            + "ORDER BY p.pinned DESC, p.createdAt ASC",
            countQuery = "SELECT COUNT(p.id) FROM Post p WHERE p.thread.id = :threadId "
                    + "AND (p.quarantined = false OR p.author.id = :viewerId)")
    Page<Post> findVisiblePageByThreadId(@Param("threadId") Long threadId, @Param("viewerId") Long viewerId,
            Pageable pageable);

    /**
     * How many messages of the thread come before this one in the order the
     * thread page uses —pinned first, then by date—, for a viewer who sees
     * everything (the staff). The page a message sits on is this count
     * divided by the page size; the two queries must agree on the order, or a
     * permalink would land on the wrong page.
     */
    @Query("SELECT COUNT(o) FROM Post o WHERE o.thread.id = :threadId "
            + "AND (o.pinned = true AND :pinned = false "
            + "OR o.pinned = :pinned AND (o.createdAt < :createdAt "
            + "OR o.createdAt = :createdAt AND o.id < :postId))")
    long countPrecedingInThread(@Param("threadId") Long threadId, @Param("pinned") boolean pinned,
            @Param("createdAt") Instant createdAt, @Param("postId") Long postId);

    /**
     * Same count for a regular viewer, whose page leaves out the quarantine of
     * other members; see {@link #findVisiblePageByThreadId}.
     */
    @Query("SELECT COUNT(o) FROM Post o WHERE o.thread.id = :threadId "
            + "AND (o.quarantined = false OR o.author.id = :viewerId) "
            + "AND (o.pinned = true AND :pinned = false "
            + "OR o.pinned = :pinned AND (o.createdAt < :createdAt "
            + "OR o.createdAt = :createdAt AND o.id < :postId))")
    long countVisiblePrecedingInThread(@Param("threadId") Long threadId, @Param("viewerId") Long viewerId,
            @Param("pinned") boolean pinned, @Param("createdAt") Instant createdAt, @Param("postId") Long postId);

    /**
     * Ids of the opening message of each of the given threads —the earliest
     * one written—, so a feed can tell "opened a thread" from "replied in".
     * The same instant twice in one thread (the demo seed does that) returns
     * both ids; the caller treats either as the opener.
     */
    @Query("select p.id from Post p where p.thread.id in :threadIds "
            + "and p.createdAt = (select min(o.createdAt) from Post o where o.thread.id = p.thread.id)")
    List<Long> findOpeningPostIds(@Param("threadIds") java.util.Collection<Long> threadIds);

    /**
     * The opening messages themselves, same rule as {@link #findOpeningPostIds}:
     * the excerpts of a whole feed in one read.
     */
    @Query("select p from Post p where p.thread.id in :threadIds "
            + "and p.createdAt = (select min(o.createdAt) from Post o where o.thread.id = p.thread.id)")
    List<Post> findOpeningPosts(@Param("threadIds") java.util.Collection<Long> threadIds);

    /**
     * Visible replies written since {@code since} in each of the given threads
     * —the opening message does not count— as {@code [threadId, count]} rows;
     * threads without any are absent. Feeds the "activity in the threads you
     * watch" block of the weekly digest.
     */
    @Query("select p.thread.id, count(p) from Post p where p.thread.id in :threadIds "
            + "and p.createdAt > :since and p.quarantined = false "
            + "and p.createdAt > (select min(o.createdAt) from Post o where o.thread.id = p.thread.id) "
            + "group by p.thread.id")
    List<Object[]> countNewByThreadIds(@Param("threadIds") java.util.Collection<Long> threadIds,
            @Param("since") java.time.Instant since);

    /**
     * The newest visible message of each of the given threads —not deleted, not
     * held in the quarantine—, with its author preloaded: the "latest reply"
     * of the forum index and of the board listings. Two messages of one thread
     * written within the same instant (the demo seed does that) both come back;
     * the caller keeps the highest id.
     */
    @Query("select p from Post p join fetch p.author where p.thread.id in :threadIds "
            + "and p.quarantined = false and p.createdAt = (select max(o.createdAt) from Post o "
            + "where o.thread.id = p.thread.id and o.quarantined = false)")
    List<Post> findLatestVisibleByThreadIds(@Param("threadIds") java.util.Collection<Long> threadIds);

    /**
     * The opening message of each given thread when the community may read
     * it in a listing: neither held in the quarantine nor marked as sensitive
     * content (that notice must not be bypassed by a preview). A thread whose
     * opening is hidden is simply absent.
     */
    @Query("select p from Post p where p.thread.id in :threadIds "
            + "and p.quarantined = false and p.sensitiveContent = false "
            + "and p.id = (select min(o.id) from Post o where o.thread.id = p.thread.id)")
    List<Post> findPreviewableOpeningsByThreadIds(@Param("threadIds") java.util.Collection<Long> threadIds);

    /**
     * Instant of the newest visible message of a thread, to realign its
     * activity stamp after a message leaves or comes out of the quarantine.
     * Empty when nothing of the thread is visible.
     */
    @Query("select max(p.createdAt) from Post p where p.thread.id = :threadId and p.quarantined = false")
    Optional<Instant> findLatestVisibleInstant(@Param("threadId") Long threadId);

    /**
     * Every visible message of a thread, for the staff actions that hide or bring
     * back the thread with everything inside it.
     */
    List<Post> findByThreadId(Long threadId);

    /**
     * Who wrote in a thread and how much, busiest first: the participants of
     * the thread map. Each row is {@code [authorId, count]}.
     */
    @Query("select p.author.id, count(p) from Post p where p.thread.id = :threadId and p.quarantined = false "
            + "group by p.author.id order by count(p) desc, min(p.createdAt) asc")
    List<Object[]> countVisibleByAuthorInThread(@Param("threadId") Long threadId);

    /** Reactions gathered by the visible messages of a thread. */
    @Query("select coalesce(sum(p.likeCount), 0) from Post p where p.thread.id = :threadId and p.quarantined = false")
    long sumVisibleReactionsInThread(@Param("threadId") Long threadId);

    /**
     * The most reacted visible messages of a thread, for the thread map.
     * Only messages with at least one reaction count: an empty map says so.
     */
    @Query("select p from Post p join fetch p.author where p.thread.id = :threadId and p.quarantined = false "
            + "and p.likeCount > 0 order by p.likeCount desc, p.createdAt asc")
    List<Post> findMostReactedInThread(@Param("threadId") Long threadId, Pageable pageable);

    /**
     * The messages that left with a thread, at the exact instant it was hidden.
     * Native on purpose: the visibility filter of the entity closes the door to
     * deleted rows, and a restore has to walk through it.
     */
    @Query(value = "select * from posts where thread_id = :threadId and deleted_at = :moment",
            nativeQuery = true)
    List<Post> findDeletedWithThreadAt(@Param("threadId") Long threadId, @Param("moment") Instant moment);

    /**
     * One page of the messages hidden together with their thread, in reading
     * order, for the staff who opens the deleted thread before deciding whether
     * to bring it back. Messages deleted on their own, earlier, stay out: they
     * would not come back with the thread either.
     */
    @Query(value = "select * from posts where thread_id = :threadId and deleted_at = :moment "
            + "order by pinned desc, created_at asc",
            countQuery = "select count(*) from posts where thread_id = :threadId and deleted_at = :moment",
            nativeQuery = true)
    Page<Post> findDeletedPageWithThreadAt(@Param("threadId") Long threadId, @Param("moment") Instant moment,
            Pageable pageable);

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
     * The visible message with its row locked until the transaction ends, for
     * the reactions that move {@code like_count} (S-71). Thread and author stay
     * lazy so that the author can be locked afterwards with fresh state.
     */
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from Post p where p.id = :id")
    Optional<Post> findByIdForUpdate(@Param("id") Long id);

    /**
     * Loads a message together with its thread and author for rendering.
     */
    @Query("select p from Post p join fetch p.thread join fetch p.author where p.id = :id")
    Optional<Post> findWithRelationsById(Long id);

    /**
     * Same as {@link #findWithRelationsById} for a whole page of identifiers:
     * the report queue resolves its subjects in one read. Hidden messages are
     * simply absent, as the visibility filter intends.
     */
    @Query("select p from Post p join fetch p.thread join fetch p.author where p.id in :ids")
    List<Post> findWithRelationsByIdIn(@Param("ids") Collection<Long> ids);

    /**
     * Global feed of the latest messages, used by the "what's new" page.
     */
    @Query(value = "select p from Post p join fetch p.thread t join fetch t.category join fetch p.author "
            + "where t.deleted = false and p.quarantined = false order by p.createdAt desc",
            countQuery = "select count(p.id) from Post p where p.thread.deleted = false and p.quarantined = false")
    Page<Post> findLatest(Pageable pageable);

    /**
     * All visible messages of one author, newest first ("find all content").
     * Messages still held in the quarantine and messages of a deleted thread
     * stay out, exactly as in every other public listing.
     */
    @Query(value = "select p from Post p join fetch p.thread t join fetch t.category join fetch p.author "
            + "where p.author.id = :authorId and t.deleted = false and p.quarantined = false",
            countQuery = "select count(p.id) from Post p where p.author.id = :authorId "
                    + "and p.thread.deleted = false and p.quarantined = false")
    Page<Post> findVisibleByAuthorId(Long authorId, Pageable pageable);

    /**
     * Finds the latest visible messages written by a member.
     */
    List<Post> findTop5ByAuthorIdAndThreadDeletedFalseAndQuarantinedFalseOrderByCreatedAtDesc(Long authorId);

    /**
     * The latest visible messages of a member with their thread already
     * loaded: the profile links each one to its discussion, and reading the
     * thread lazily costs one statement per distinct thread.
     */
    @Query("select p from Post p join fetch p.thread t where p.author.id = :authorId "
            + "and t.deleted = false and p.quarantined = false order by p.createdAt desc")
    List<Post> findRecentByAuthorWithThread(@Param("authorId") Long authorId, Pageable pageable);

    /** The same list, as a page: the profile walks the whole history of a member (B-111). */
    @Query(value = "select p from Post p join fetch p.thread t where p.author.id = :authorId "
            + "and t.deleted = false and p.quarantined = false order by p.createdAt desc",
            countQuery = "select count(p) from Post p join p.thread t where p.author.id = :authorId "
            + "and t.deleted = false and p.quarantined = false")
    Page<Post> pageByAuthorWithThread(@Param("authorId") Long authorId, Pageable pageable);

    /**
     * Everything a member wrote, oldest first, for their data export: held
     * messages included (they are theirs), messages of deleted threads
     * included (the thread is gone for the community, not for its author).
     */
    @Query("select p from Post p join fetch p.thread t where p.author.id = :authorId "
            + "order by p.createdAt asc, p.id asc")
    List<Post> findAllByAuthorForExport(@Param("authorId") Long authorId, Pageable pageable);

    /**
     * Visible monthly messages grouped by author. The staff can delete or
     * quarantine a message later, so this is deliberately derived from the
     * source rows instead of a resettable member counter.
     */
    @Query("select p.author.id, count(p.id) from Post p "
            + "where p.createdAt >= :from and p.createdAt < :until "
            + "and p.deleted = false and p.quarantined = false and p.thread.deleted = false "
            + "and p.author.deletedAt is null "
            + "group by p.author.id order by count(p.id) desc")
    List<Object[]> findMonthlyAuthorActivity(@Param("from") Instant from, @Param("until") Instant until,
            Pageable pageable);

    /** The same aggregation restricted to one published child forum. */
    @Query("select p.author.id, count(p.id) from Post p "
            + "where p.createdAt >= :from and p.createdAt < :until "
            + "and p.deleted = false and p.quarantined = false and p.thread.deleted = false "
            + "and p.thread.category.slug = :categorySlug and p.author.deletedAt is null "
            + "group by p.author.id order by count(p.id) desc")
    List<Object[]> findMonthlyAuthorActivityInCategory(@Param("from") Instant from, @Param("until") Instant until,
            @Param("categorySlug") String categorySlug, Pageable pageable);

    /**
     * Counts the messages of a thread.
     */
    long countByThreadId(Long threadId);

    /**
     * Counts the messages of a member the community can read: the profile
     * counter, which the quarantine does not feed until the staff approves.
     */
    long countByAuthorIdAndQuarantinedFalse(Long authorId);

    /**
     * Quarantined messages waiting for the staff, oldest first, with the
     * thread and the author each row shows fetched in the same read.
     */
    @Query("select p from Post p join fetch p.thread join fetch p.author where p.quarantined = true "
            + "order by p.createdAt asc, p.id asc")
    List<Post> findByQuarantinedTrueOrderByCreatedAtAsc(Pageable pageable);

    /** Count of quarantined messages, for the moderation counters. */
    long countByQuarantinedTrue();

    /**
     * Messages by id with thread, board and author loaded: the search loads
     * the page its index ranked in one read and restores the ranking itself.
     */
    @Query("select p from Post p join fetch p.thread t join fetch t.category join fetch p.author "
            + "where p.id in :ids")
    List<Post> findWithThreadAndCategoryByIdIn(@Param("ids") Collection<Long> ids);
}
