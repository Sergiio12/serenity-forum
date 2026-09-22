package com.serenity.forum.trophy;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

/**
 * Persistence access for {@link UserTrophy} entities.
 */
public interface UserTrophyRepository extends JpaRepository<UserTrophy, Long> {

    /**
     * Lists every trophy earned by a member, most recent first, with each
     * definition already loaded: the profile shows the title and points of
     * every trophy and the ranking sums them, and reading the definitions
     * lazily costs one statement per distinct one.
     */
    @Query("select ut from UserTrophy ut join fetch ut.definition where ut.user.id = :userId "
            + "order by ut.awardedAt desc")
    List<UserTrophy> findByUserWithDefinition(@Param("userId") Long userId);

    /**
     * Checks whether a member already earned a concrete trophy definition.
     */
    boolean existsByUserIdAndDefinitionId(Long userId, Long definitionId);
}
