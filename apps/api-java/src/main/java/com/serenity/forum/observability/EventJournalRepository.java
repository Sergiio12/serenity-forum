package com.serenity.forum.observability;

import java.time.Instant;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Data access for the unified event journal. */
public interface EventJournalRepository extends JpaRepository<JournalEvent, Long> {

    /** Retention sweep: how many rows predate the cutoff. */
    long deleteByCreatedAtBefore(Instant cutoff);

    /**
     * Filtered listing, newest first. The order lives in the query, so the
     * pageable stays unsorted. The term matches action and detail, handy for
     * «show me everything of this sort» explorations.
     */
    @Query("select e from JournalEvent e where (:level is null or e.level = :level) "
            + "and (:channel is null or e.channel = :channel or e.channel like concat(:channel, '.%')) "
            + "and (:actor is null or e.actor = :actor) "
            + "and (:ip is null or e.ip = :ip) "
            + "and (:correlation is null or e.correlationId = :correlation) "
            + "and (:term is null or lower(e.action) like concat('%', :term, '%') "
            + "or (e.detail is not null and lower(e.detail) like concat('%', :term, '%'))) "
            + "order by e.createdAt desc, e.id desc")
    Page<JournalEvent> search(@Param("level") String level, @Param("channel") String channel,
            @Param("actor") String actor, @Param("ip") String ip,
            @Param("correlation") String correlation, @Param("term") String term, Pageable pageable);
}
