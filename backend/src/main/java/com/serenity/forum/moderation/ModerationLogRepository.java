package com.serenity.forum.moderation;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

/**
 * Persistence access for {@link ModerationLog} entries.
 */
public interface ModerationLogRepository extends JpaRepository<ModerationLog, Long> {

    /**
     * Lists the audit trail, newest first.
     */
    Page<ModerationLog> findAllByOrderByCreatedAtDesc(Pageable pageable);

    /**
     * Counts every stored entry.
     */
    long countBy();
}
