package com.serenity.forum.tag;

import com.serenity.forum.thread.ForumThread;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;

/**
 * Data access for the thread-to-tag links.
 */
public interface ThreadTagRepository extends JpaRepository<ThreadTag, Long> {

    /** The tag links of one thread with their tags loaded, in title order. */
    @Query("select tt from ThreadTag tt join fetch tt.tag g where tt.thread.id = :threadId order by g.title asc")
    List<ThreadTag> findByThreadIdOrderByTagTitleAsc(@Param("threadId") Long threadId);

    /** The tag links of a listing with their tags loaded: one query, not one per tag. */
    @Query("select tt from ThreadTag tt join fetch tt.tag where tt.thread in :threads")
    List<ThreadTag> findByThreadIn(@Param("threads") Collection<ForumThread> threads);

    /** One page of the threads wearing a tag, newest activity first, threads and their authors loaded. */
    @Query(value = "select tt from ThreadTag tt join fetch tt.thread t join fetch t.author "
            + "where tt.tag.slug = :slug and t.deleted = false and t.awaitingReview = false "
            + "order by t.lastPostAt desc",
            countQuery = "select count(tt) from ThreadTag tt where tt.tag.slug = :slug "
                    + "and tt.thread.deleted = false and tt.thread.awaitingReview = false")
    Page<ThreadTag> pageByTagSlug(@Param("slug") String slug, Pageable pageable);

    @Query("select distinct tt.thread from ThreadTag tt where tt.tag.slug in :slugs "
            + "and tt.thread.deleted = false and tt.thread.awaitingReview = false and tt.thread.id <> :threadId "
            + "order by tt.thread.replyCount desc")
    List<ForumThread> findThreadsWithTags(@Param("slugs") Collection<String> slugs,
            @Param("threadId") Long threadId, Pageable pageable);

    /**
     * Threads carrying a tag whose title or slug matches the pattern,
     * newest first. Lets keyword search reach tagged content.
     */
    @Query("select distinct tt.thread from ThreadTag tt where tt.thread.deleted = false "
            + "and tt.thread.awaitingReview = false "
            + "and (lower(tt.tag.title) like lower(:pattern) or lower(tt.tag.slug) like lower(:pattern) "
            + "or exists (select a.id from TagAlias a where a.tag = tt.tag "
            + "and lower(a.slug) like lower(:pattern))) "
            + "order by tt.thread.lastPostAt desc")
    List<ForumThread> searchThreadsByTagPattern(@Param("pattern") String pattern, Pageable pageable);

    /**
     * Threads opened since {@code since} under any of the given tags, newest
     * first: the "new in the tags you watch" block of the weekly digest.
     */
    @Query("select distinct tt.thread from ThreadTag tt where tt.tag.id in :tagIds "
            + "and tt.thread.deleted = false and tt.thread.awaitingReview = false "
            + "and tt.thread.createdAt > :since order by tt.thread.createdAt desc")
    List<ForumThread> findNewThreadsWithTagIds(@Param("tagIds") Collection<Long> tagIds,
            @Param("since") java.time.Instant since, Pageable pageable);

    /** Links currently using one canonical tag, for staff merges. */
    List<ThreadTag> findByTagId(Long tagId);

    /** Avoids creating a duplicate link when two tags are merged. */
    boolean existsByThreadIdAndTagId(Long threadId, Long tagId);

    /** Recomputes the aggregate after a merge instead of trusting old counters. */
    long countByTagId(Long tagId);

    void deleteByThreadId(Long threadId);
}
