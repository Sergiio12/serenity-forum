package com.serenity.forum.resource;

import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Persistence access for the small public wiki attached to forum boards. */
public interface ForumResourceRepository extends JpaRepository<ForumResource, Long> {

    /** Lists visible resources in their staff-defined order. */
    @Query(value = "select r from ForumResource r join fetch r.author join fetch r.category "
            + "where r.deleted = false and r.category.slug = :slug "
            + "order by r.position asc, r.updatedAt desc, r.id asc",
            countQuery = "select count(r.id) from ForumResource r "
                    + "where r.deleted = false and r.category.slug = :slug")
    Page<ForumResource> findVisibleByCategorySlug(@Param("slug") String slug, Pageable pageable);

    /** Stable lookup used by public links and editor actions. */
    Optional<ForumResource> findByPublicKey(String publicKey);

    /** Appends a new page after the existing pages of the board. */
    @Query("select coalesce(max(r.position), -1) from ForumResource r "
            + "where r.deleted = false and r.category.id = :categoryId")
    int maxPositionByCategoryId(@Param("categoryId") Long categoryId);
}
