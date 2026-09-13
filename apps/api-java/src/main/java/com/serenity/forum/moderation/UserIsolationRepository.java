package com.serenity.forum.moderation;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

/**
 * Persistence for isolation pairs between members.
 */
public interface UserIsolationRepository extends JpaRepository<UserIsolation, Long> {

    boolean existsByUserIdAndTargetId(Long userId, Long targetId);

    boolean existsByUserUsernameAndTargetUsername(String username, String targetUsername);

    List<UserIsolation> findByUserUsernameOrderByCreatedAtDesc(String username);

    List<UserIsolation> findByTargetUsernameOrderByCreatedAtDesc(String targetUsername);

    List<UserIsolation> findAllByOrderByCreatedAtDesc();

    /** Isolations a member is part of, on either side of the pair. */
    long countByUserIdOrTargetId(Long userId, Long targetId);

    void deleteByUserIdAndTargetId(Long userId, Long targetId);
}
