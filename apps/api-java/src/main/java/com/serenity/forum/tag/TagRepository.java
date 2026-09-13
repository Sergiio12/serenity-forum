package com.serenity.forum.tag;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

/**
 * Data access for tags.
 */
public interface TagRepository extends JpaRepository<Tag, Long> {

    Optional<Tag> findBySlug(String slug);

    List<Tag> findAllByOrderByUseCountDescTitleAsc(Pageable pageable);

    List<Tag> findByTitleContainingIgnoreCaseOrderByUseCountDesc(String pattern, Pageable pageable);
}
