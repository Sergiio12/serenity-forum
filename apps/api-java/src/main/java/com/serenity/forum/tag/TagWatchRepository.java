package com.serenity.forum.tag;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

/**
 * Persistence access for {@link TagWatch} rows.
 */
public interface TagWatchRepository extends JpaRepository<TagWatch, Long> {

    /** The watch of a member over a tag, if any. */
    Optional<TagWatch> findByTagSlugAndUserId(String slug, Long userId);

    /** Every tag a member watches, alphabetically, with the tag loaded. */
    @Query("select w from TagWatch w join fetch w.tag t where w.user.id = :userId order by t.title asc")
    List<TagWatch> findByUserId(Long userId);

    /** The watches of one canonical tag, for staff merges. */
    List<TagWatch> findByTagId(Long tagId);

    /** Whether a member already watches the merge destination. */
    Optional<TagWatch> findByTagIdAndUserId(Long tagId, Long userId);

    /** How many members watch a tag. */
    long countByTagId(Long tagId);

    /** How many tags one member watches, for the ceiling (S-107). */
    long countByUserId(Long userId);

    /**
     * Watchers of any of the given tags, oldest watch first, with user and tag
     * loaded so the notification loop issues no extra queries.
     */
    @Query("select w from TagWatch w join fetch w.user join fetch w.tag where w.tag.id in :tagIds "
            + "order by w.createdAt asc, w.id asc")
    List<TagWatch> findWatchersOf(Collection<Long> tagIds, Pageable pageable);
}
