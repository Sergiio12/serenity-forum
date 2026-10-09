package com.serenity.forum.event;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Persistence access for the public community calendar. */
public interface CommunityEventRepository extends JpaRepository<CommunityEvent, Long> {

    /**
     * Includes an event that began before the selected month when it is still
     * running inside it. The explicit deleted predicates document the public
     * contract alongside the entity's SQL restriction.
     */
    @Query(value = "select e from CommunityEvent e join fetch e.organizer "
            + "where e.deleted = false and e.startsAt < :until "
            + "and (e.endsAt >= :from or (e.endsAt is null and e.startsAt >= :from)) "
            + "order by e.startsAt asc",
            countQuery = "select count(e.id) from CommunityEvent e "
                    + "where e.deleted = false and e.startsAt < :until "
                    + "and (e.endsAt >= :from or (e.endsAt is null and e.startsAt >= :from))")
    Page<CommunityEvent> findVisibleBetween(@Param("from") Instant from, @Param("until") Instant until,
            Pageable pageable);

    /**
     * Events for the subscription feed. The one-day look-behind lets a client
     * still see an event in progress; the caller bounds the future window and
     * the page size so a forgotten calendar subscription cannot turn into an
     * unbounded response.
     */
    @Query("select e from CommunityEvent e join fetch e.organizer "
            + "where e.deleted = false and e.startsAt < :until "
            + "and (e.endsAt is null and e.startsAt >= :from or e.endsAt >= :from) "
            + "order by e.startsAt asc, e.id asc")
    List<CommunityEvent> findForCalendar(@Param("from") Instant from, @Param("until") Instant until,
            Pageable pageable);

    /** Looks up the stable public reference used by the calendar links. */
    Optional<CommunityEvent> findByPublicKey(String publicKey);
}
