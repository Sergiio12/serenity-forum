package com.serenity.forum.thread;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

/**
 * Persistence access for {@link ForumThread} entities plus the board aggregate queries.
 */
public interface ForumThreadRepository extends JpaRepository<ForumThread, Long>,
        JpaSpecificationExecutor<ForumThread> {

    /** Visible discussions only: soft-deleted threads stay out of the site totals. */
    long countByDeletedFalseAndAwaitingReviewFalse();

    /** Visible threads a member opened: the «Hilos abiertos» figure of the profile. */
    long countByAuthorIdAndDeletedFalseAndAwaitingReviewFalse(Long authorId);

    /**
     * Hidden threads of the moderation overview. Native because the visibility
     * filter of the entity excludes exactly the rows this has to count.
     */
    @Query(value = "select count(*) from forum_threads where deleted = true", nativeQuery = true)
    long countHiddenThreads();

    /**
     * Loads a thread whether it is hidden or not: the staff restore needs the row
     * the filter hides from everybody else.
     */
    @Query(value = "select * from forum_threads where id = :id", nativeQuery = true)
    Optional<ForumThread> findIncludingHidden(@Param("id") Long id);

    /**
     * The visible thread with its row locked until the transaction ends, for
     * the writes that add to {@code reply_count} (S-71): simultaneous replies
     * queue on the row instead of each writing the count it read.
     */
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select t from ForumThread t where t.id = :id")
    Optional<ForumThread> findByIdForUpdate(@Param("id") Long id);

    /** Lookup by the public identifier shown in URLs. */
    Optional<ForumThread> findByPublicKey(String publicKey);

    /**
     * The same lookup without the visibility filter: resolving a public URL is
     * not a visibility decision. Whether the caller may see the thread is
     * settled afterwards, with the same 404 for everybody who may not.
     */
    @Query(value = "select * from forum_threads where public_key = :publicKey", nativeQuery = true)
    Optional<ForumThread> findByPublicKeyIncludingHidden(@Param("publicKey") String publicKey);

    // Every public listing skips the threads whose opening message is still in
    // the quarantine (`awaitingReview`): for the community they do not exist yet.

    /**
     * Lists the threads of a board, fixed threads first, then by latest activity.
     */
    @Query(value = "select t from ForumThread t join fetch t.author where t.category.slug = :slug "
            + "and t.deleted = false and t.awaitingReview = false",
            countQuery = "select count(t.id) from ForumThread t where t.category.slug = :slug "
                    + "and t.deleted = false and t.awaitingReview = false")
    Page<ForumThread> findByCategorySlug(String slug, Pageable pageable);

    /**
     * Lists the threads of a board wearing a prefix, same ordering contract.
     */
    @Query(value = "select t from ForumThread t join fetch t.author where t.category.slug = :slug "
            + "and t.deleted = false and t.awaitingReview = false and t.prefix.prefixKey = :prefixKey",
            countQuery = "select count(t.id) from ForumThread t where t.category.slug = :slug "
                    + "and t.deleted = false and t.awaitingReview = false and t.prefix.prefixKey = :prefixKey")
    Page<ForumThread> findByCategorySlugAndPrefixKey(String slug, String prefixKey, Pageable pageable);

    /**
     * The most active threads of the last week, for the trending widget.
     */
    @Query("select t from ForumThread t where t.deleted = false and t.awaitingReview = false "
            + "and t.lastPostAt > :since order by t.replyCount desc, t.lastPostAt desc")
    java.util.List<ForumThread> findTrending(@org.springframework.data.repository.query.Param("since")
            java.time.Instant since, Pageable limit);

    /**
     * Counts one more view without loading and re-saving the row: a reader is
     * not an edit, so it must not stamp {@code updated_by}, must not open an
     * audit revision of the thread and must not lose increments between two
     * concurrent readers.
     */
    @org.springframework.data.jpa.repository.Modifying
    @Query("update ForumThread t set t.viewCount = t.viewCount + 1 where t.id = :id")
    void countView(@Param("id") Long id);

    /**
     * The newest active thread of every board, in one query: the forum index
     * used to ask one per board. Ties on {@code lastPostAt} return both rows;
     * the caller keeps one.
     */
    @Query("select t from ForumThread t join fetch t.author where t.deleted = false and t.awaitingReview = false "
            + "and t.lastPostAt = (select max(o.lastPostAt) from ForumThread o where o.category = t.category "
            + "and o.deleted = false and o.awaitingReview = false)")
    List<ForumThread> findLatestPerCategory();

    /**
     * Aggregated thread and message totals per board for the forum index.
     */
    @Query("select t.category.id as categoryId, count(t.id) as threadCount, "
            + "coalesce(sum(t.replyCount), 0) + count(t.id) as messageCount "
            + "from ForumThread t where t.deleted = false and t.awaitingReview = false group by t.category.id")
    List<CategoryTotals> totalsPerCategory();

    /**
     * Column projection of {@link #totalsPerCategory()}.
     */
    interface CategoryTotals {

        Long getCategoryId();

        long getThreadCount();

        long getMessageCount();
    }

    /**
     * Finds the threads created by a member, most recent first.
     */
    List<ForumThread> findTop5ByAuthorIdAndDeletedFalseAndAwaitingReviewFalseOrderByCreatedAtDesc(Long authorId);

    /**
     * The latest discussions of a member with their board already loaded: the
     * profile prints the board of each one, and reading it lazily costs one
     * statement per distinct board.
     */
    @Query("select t from ForumThread t join fetch t.category where t.author.id = :authorId "
            + "and t.deleted = false and t.awaitingReview = false order by t.createdAt desc")
    List<ForumThread> findRecentByAuthorWithCategory(@Param("authorId") Long authorId, Pageable pageable);

    /** The same list, as a page: the profile walks the whole history of a member (B-111). */
    @Query(value = "select t from ForumThread t join fetch t.category where t.author.id = :authorId "
            + "and t.deleted = false and t.awaitingReview = false order by t.createdAt desc",
            countQuery = "select count(t) from ForumThread t where t.author.id = :authorId "
            + "and t.deleted = false and t.awaitingReview = false")
    Page<ForumThread> pageByAuthorWithCategory(@Param("authorId") Long authorId, Pageable pageable);

    /** Every discussion a member opened, oldest first, for their data export. */
    @Query("select t from ForumThread t join fetch t.category where t.author.id = :authorId "
            + "order by t.createdAt asc, t.id asc")
    List<ForumThread> findAllByAuthorForExport(@Param("authorId") Long authorId, Pageable pageable);

    /** Paged history of one author's discussions, for the member content search. */
    Page<ForumThread> findByAuthorIdAndDeletedFalseAndAwaitingReviewFalseOrderByLastPostAtDesc(Long authorId,
            Pageable pageable);

    /**
     * Counts threads currently soft deleted, shown in the moderation dashboard.
     */
    long countByDeletedTrue();

    /**
     * Threads of one board with activity after the given instant: the "new"
     * counter of the forum index for a member whose last visit is that mark.
     */
    long countByCategoryIdAndDeletedFalseAndAwaitingReviewFalseAndLastPostAtAfter(Long categoryId,
            java.time.Instant since);

    /**
     * The threads with the latest activity, author and board loaded, for the
     * public RSS feed: the caller caps the window.
     */
    @Query("select t from ForumThread t join fetch t.author join fetch t.category "
            + "where t.deleted = false and t.awaitingReview = false order by t.lastPostAt desc")
    java.util.List<ForumThread> findLatestForFeed(Pageable pageable);

    /**
     * Threads by id with author and board loaded: the search loads the page
     * its index ranked in one read and restores the ranking itself.
     */
    @Query("select t from ForumThread t join fetch t.author join fetch t.category where t.id in :ids")
    List<ForumThread> findWithAuthorAndCategoryByIdIn(@Param("ids") java.util.Collection<Long> ids);
}
