package com.serenity.forum.category;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

/**
 * Persistence access for {@link Category} entities.
 */
public interface CategoryRepository extends JpaRepository<Category, Long> {

    /**
     * Lists the top-level boards (group headers) in display order.
     */
    List<Category> findAllByParentIsNullOrderByPositionAsc();

    /**
     * Lists the child boards of a group in display order.
     */
    List<Category> findAllByParentOrderByPositionAsc(Category parent);

    /** Every child board of every group, ordered; the index groups them itself. */
    List<Category> findAllByParentIsNotNullOrderByPositionAsc();

    /**
     * Finds a board by its slug.
     */
    Optional<Category> findBySlug(String slug);

    /**
     * Checks whether a slug is already taken by any board.
     */
    boolean existsBySlug(String slug);
}
