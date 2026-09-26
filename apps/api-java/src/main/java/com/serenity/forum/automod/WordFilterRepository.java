package com.serenity.forum.automod;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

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

    /**
     * Brings a removed rule back to life with a new action. The unique index on the
     * pattern is still occupied by the hidden row, so creating that pattern again has
     * to restore it rather than insert a second one; the row keeps the number of times
     * it has ever matched. Returns how many rules came back.
     */
    @Modifying
    @Query(value = "update word_filters set deleted = false, deleted_at = null, deleted_by = null, "
            + "action = :action, enabled = true, updated_at = :moment, updated_by = :actor "
            + "where pattern = :pattern and deleted = true", nativeQuery = true)
    int revive(@Param("pattern") String pattern, @Param("action") String action,
            @Param("actor") Long actor, @Param("moment") Instant moment);
}
