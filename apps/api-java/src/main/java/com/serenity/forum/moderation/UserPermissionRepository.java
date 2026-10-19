package com.serenity.forum.moderation;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

/**
 * Persistence for granular permission overrides.
 */
public interface UserPermissionRepository extends JpaRepository<UserPermission, Long> {

    Optional<UserPermission> findByUserIdAndPermission(Long userId, String permission);

    List<UserPermission> findByUserId(Long userId);

    /** Whether the member holds any delegated permission at all (the staff perimeter, S-27). */
    boolean existsByUserIdAndAllowedTrue(Long userId);
}
