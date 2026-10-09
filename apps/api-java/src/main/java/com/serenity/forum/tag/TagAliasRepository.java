package com.serenity.forum.tag;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

/** Persistence access for tag synonyms and historical slugs. */
public interface TagAliasRepository extends JpaRepository<TagAlias, Long> {

    Optional<TagAlias> findBySlug(String slug);

    List<TagAlias> findByTagIdOrderBySlugAsc(Long tagId);

    List<TagAlias> findBySlugContainingIgnoreCaseOrderBySlugAsc(String pattern, Pageable pageable);
}
