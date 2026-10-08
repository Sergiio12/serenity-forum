package com.serenity.forum.safety;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * Persistence of the safety lexicon.
 */
public interface SafetyTermRepository extends JpaRepository<SafetyTerm, Long> {

    List<SafetyTerm> findByEnabledTrue();

    List<SafetyTerm> findAllByOrderBySeverityAscPatternAsc();

    Optional<SafetyTerm> findByPattern(String pattern);

    /**
     * Brings back a soft-deleted term with the given pattern, so re-adding an
     * entry restores its row instead of colliding with the unique index.
     */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = "update safety_terms set deleted = false, deleted_at = null, deleted_by = null, "
            + "enabled = true, severity = :severity, updated_at = CURRENT_TIMESTAMP, updated_by = :actor "
            + "where pattern = :pattern and deleted = true", nativeQuery = true)
    int revive(@Param("pattern") String pattern, @Param("severity") String severity, @Param("actor") Long actor);
}
