package com.serenity.forum.trophy;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

/**
 * Persistence access for {@link UserTrophy} entities.
 */
public interface UserTrophyRepository extends JpaRepository<UserTrophy, Long> {

    /**
     * Lists every trophy earned by a member, most recent first.
     */
    List<UserTrophy> findByUserIdOrderByAwardedAtDesc(Long userId);

    /**
     * Checks whether a member already earned a concrete trophy definition.
     */
    boolean existsByUserIdAndDefinitionId(Long userId, Long definitionId);
}
