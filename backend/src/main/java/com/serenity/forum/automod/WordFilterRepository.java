package com.serenity.forum.automod;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

/**
 * Persistence access for {@link WordFilter} rules.
 */
public interface WordFilterRepository extends JpaRepository<WordFilter, Long> {

    /** Every rule, newest first. */
    List<WordFilter> findAllByOrderByCreatedAtDesc();

    /** Rules currently taking part in the screening of new messages. */
    List<WordFilter> findByEnabledTrue();

    /** Detects a duplicated rule; patterns are stored lowercased. */
    Optional<WordFilter> findByPattern(String pattern);
}
