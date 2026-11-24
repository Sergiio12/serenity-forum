package com.serenity.forum.ignore;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

/**
 * Data access for ignored-member relationships.
 */
public interface UserIgnoreRepository extends JpaRepository<UserIgnore, Long> {

    boolean existsByIgnorerIdAndIgnoredId(Long ignorerId, Long ignoredId);

    long countByIgnorerId(Long ignorerId);

    Optional<UserIgnore> findByIgnorerIdAndIgnoredId(Long ignorerId, Long ignoredId);

    @Query("select i.ignored.id from UserIgnore i where i.ignorer.id = :ignorerId")
    List<Long> findIgnoredIds(@Param("ignorerId") Long ignorerId);

    @Query("select i from UserIgnore i join fetch i.ignored where i.ignorer.id = :ignorerId "
            + "order by i.createdAt desc")
    List<UserIgnore> findByIgnorerId(@Param("ignorerId") Long ignorerId);
}
