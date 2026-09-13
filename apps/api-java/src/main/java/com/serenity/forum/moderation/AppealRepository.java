package com.serenity.forum.moderation;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

/**
 * Persistence for appeals against bans.
 */
public interface AppealRepository extends JpaRepository<Appeal, Long> {

    Page<Appeal> findByStatusOrderByCreatedAtDesc(AppealStatus status, Pageable pageable);

    Page<Appeal> findAllByOrderByCreatedAtDesc(Pageable pageable);

    Optional<Appeal> findByBanId(Long banId);

    boolean existsByBanId(Long banId);

    long countByStatus(AppealStatus status);
}
