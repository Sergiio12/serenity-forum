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
     * username, already lower-cased by the caller. The order lives in the
     * query, so the pageable stays unsorted. The casts give PostgreSQL the
     * type of a parameter that may arrive null: without them it guesses
     * {@code bytea} and {@code lower(:moderator)} fails with a 500 (H2 never
     * minded, which is why the suite did not see it).
     */
    @Query(value = "select m from ModerationLog m join fetch m.moderator "
            + "where (cast(:action as string) is null or m.action = :action) "
            + "and (cast(:moderator as string) is null or lower(m.moderator.username) = :moderator) "
            + "order by m.createdAt desc, m.id desc",
            countQuery = "select count(m) from ModerationLog m "
                    + "where (cast(:action as string) is null or m.action = :action) "
                    + "and (cast(:moderator as string) is null or lower(m.moderator.username) = :moderator)")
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
