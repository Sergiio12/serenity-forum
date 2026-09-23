package com.serenity.forum.bookmark;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;

/**
 * Persistence access for {@link Bookmark} rows.
 */
public interface BookmarkRepository extends JpaRepository<Bookmark, Long> {

    /**
     * Finds the bookmark of a member over one thread.
     */
    Optional<Bookmark> findByThreadIdAndUserId(Long threadId, Long userId);

    /**
     * Lists the bookmarks of a member over visible threads, newest first.
     *
     * <p>The thread is joined and filtered on purpose. A bookmark outlives the
     * thread it points at —nothing is deleted any more—, and its association is
     * {@code optional = false}: without the join, rendering a bookmark of a hidden
     * thread would fail to load the thread instead of skipping the row. It is
     * also fetched, so a page renders its threads without one extra read per
     * row; the count query drops the fetch on its own.</p>
     */
    @Query(value = "select b from Bookmark b join fetch b.thread t where b.user.id = :userId "
            + "and t.deleted = false order by b.createdAt desc, b.id desc",
            countQuery = "select count(b) from Bookmark b join b.thread t where b.user.id = :userId "
                    + "and t.deleted = false")
    Page<Bookmark> findVisibleByUserId(@Param("userId") Long userId, Pageable pageable);

    /**
     * Tells whether a member has bookmarked a thread.
     */
    boolean existsByThreadIdAndUserId(Long threadId, Long userId);
}
