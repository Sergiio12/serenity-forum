package com.serenity.forum.thread;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

/**
 * Persistence access for {@link ForumThread} entities plus the board aggregate queries.
 */
public interface ForumThreadRepository extends JpaRepository<ForumThread, Long> {

    /** Visible discussions only: soft-deleted threads stay out of the site totals. */
    long countByDeletedFalseAndAwaitingReviewFalse();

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

    /** Lookup by the public identifier shown in URLs. */
    Optional<ForumThread> findByPublicKey(String publicKey);

    // Every public listing skips the threads whose opening message is still in
    // the quarantine (`awaitingReview`): for the community they do not exist yet.

    /**
     * Lists the threads of a board, fixed threads first, then by latest activity.
     */
    @Query("select t from ForumThread t where t.category.slug = :slug and t.deleted = false "
            + "and t.awaitingReview = false")
    Page<ForumThread> findByCategorySlug(String slug, Pageable pageable);

    /**
     * Lists the threads of a board wearing a prefix, same ordering contract.
     */
    @Query("select t from ForumThread t where t.category.slug = :slug and t.deleted = false "
            + "and t.awaitingReview = false and t.prefix.prefixKey = :prefixKey")
    Page<ForumThread> findByCategorySlugAndPrefixKey(String slug, String prefixKey, Pageable pageable);

    /**
     * The most active threads of the last week, for the trending widget.
     */
    @Query("select t from ForumThread t where t.deleted = false and t.awaitingReview = false "
            + "and t.lastPostAt > :since order by t.replyCount desc, t.lastPostAt desc")
    java.util.List<ForumThread> findTrending(@org.springframework.data.repository.query.Param("since")
            java.time.Instant since, Pageable limit);

    /**
     * Finds the latest active thread of a board, used for the "latest post" preview.
     */
    Optional<ForumThread> findFirstByCategoryIdAndDeletedFalseAndAwaitingReviewFalseOrderByLastPostAtDesc(
            Long categoryId);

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

    /** Paged history of one author's discussions, for the member content search. */
    Page<ForumThread> findByAuthorIdAndDeletedFalseAndAwaitingReviewFalseOrderByLastPostAtDesc(Long authorId,
            Pageable pageable);

    /**
     * Searches threads by title, case insensitive.
     */
    @Query("select t from ForumThread t where t.deleted = false and t.awaitingReview = false "
            + "and lower(t.title) like lower(:pattern)")
    Page<ForumThread> searchByTitle(String pattern, Pageable pageable);

    /**
     * Searches threads by title restricted to one author: the keyword search
     * scoped to the content of a member.
     */
    @Query("select t from ForumThread t where t.deleted = false and t.awaitingReview = false "
            + "and t.author.id = :authorId and lower(t.title) like lower(:pattern)")
    Page<ForumThread> searchByTitleAndAuthor(String pattern, Long authorId, Pageable pageable);

    /**
     * Searches threads by the name of the forum they live in, so looking up
     * a board like "ansiedad" surfaces its discussions too.
     */
    @Query("select t from ForumThread t where t.deleted = false and t.awaitingReview = false "
            + "and lower(t.category.name) like lower(:pattern)")
    Page<ForumThread> searchByCategoryName(String pattern, Pageable pageable);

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
     * The threads with the latest activity, for the public RSS feed.
     */
    java.util.List<ForumThread> findTop20ByDeletedFalseAndAwaitingReviewFalseOrderByLastPostAtDesc();
}
