package com.serenity.forum.moderation;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

/**
 * Persistence access for {@link ModerationLog} entries.
 */
public interface ModerationLogRepository extends JpaRepository<ModerationLog, Long> {

    /**
     * Lists the audit trail, newest first, with the moderator of each entry
     * fetched: a page used to load every distinct moderator separately.
     */
    @Query(value = "select m from ModerationLog m join fetch m.moderator order by m.createdAt desc, m.id desc",
            countQuery = "select count(m) from ModerationLog m")
    Page<ModerationLog> findAllByOrderByCreatedAtDesc(Pageable pageable);

    /**
     * Filtered audit trail: optional exact action and optional moderator
     * username. The order lives in the query, so the pageable stays unsorted.
     */
    @Query(value = "select m from ModerationLog m join fetch m.moderator "
            + "where (:action is null or m.action = :action) "
            + "and (:moderator is null or lower(m.moderator.username) = lower(:moderator)) "
            + "order by m.createdAt desc, m.id desc",
            countQuery = "select count(m) from ModerationLog m where (:action is null or m.action = :action) "
                    + "and (:moderator is null or lower(m.moderator.username) = lower(:moderator))")
    Page<ModerationLog> search(@Param("action") ModAction action, @Param("moderator") String moderator,
            Pageable pageable);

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
