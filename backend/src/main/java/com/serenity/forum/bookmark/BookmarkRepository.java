package com.serenity.forum.bookmark;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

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
     * Lists the bookmarks of a member, newest first.
     */
    Page<Bookmark> findByUserIdOrderByCreatedAtDescIdDesc(Long userId, Pageable pageable);

    /**
     * Tells whether a member has bookmarked a thread.
     */
    boolean existsByThreadIdAndUserId(Long threadId, Long userId);
}
