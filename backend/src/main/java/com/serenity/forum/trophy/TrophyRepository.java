package com.serenity.forum.trophy;

import org.springframework.data.jpa.repository.JpaRepository;

/**
 * Persistence access for {@link TrophyDefinition} entities.
 */
public interface TrophyRepository extends JpaRepository<TrophyDefinition, Long> {
    // All lookups are simple findAll calls provided by JpaRepository.
}
