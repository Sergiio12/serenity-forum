package com.serenity.forum.moderation;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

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

    /**
     * Lists the most recent log entries about one member, newest first.
     */
    List<ModerationLog> findTop20ByTargetTypeIgnoreCaseAndTargetLabelIgnoreCaseOrderByCreatedAtDescIdDesc(
            String targetType, String targetLabel);
}
