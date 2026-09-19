package com.serenity.forum.observability;

import java.time.Instant;
import java.util.List;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Data access for the persisted anomalies. */
public interface SystemLogRepository extends JpaRepository<SystemLog, Long> {

    /** Retention sweep: how many rows predate the cutoff. */
    long deleteByCreatedAtBefore(Instant cutoff);

    /**
     * Filtered listing, newest first. The order lives in the query, so the
     * pageable stays unsorted.
     */
    @Query("select m from SystemLog m where (:level is null or m.level = :level) "
            + "and (:source is null or m.source = :source) "
            + "and (:openOnly = false or m.resolved = false) "
            + "order by m.createdAt desc, m.id desc")
    Page<SystemLog> search(@Param("level") String level, @Param("source") String source,
            @Param("openOnly") boolean openOnly, Pageable pageable);

    /** Count of one level in the last window, for the dashboard cards. */
    long countByLevelAndCreatedAtAfter(String level, Instant since);

    /** Count of anomalies waiting for review. */
    long countByResolvedFalse();

    /** Count of anomalies of the last window. */
    long countByCreatedAtAfter(Instant since);

    /** Sources present in the log, for the filter dropdown. */
    @Query("select distinct m.source from SystemLog m order by m.source")
    List<String> distinctSources();
}
