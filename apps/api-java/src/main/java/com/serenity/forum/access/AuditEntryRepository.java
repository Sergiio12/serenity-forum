package com.serenity.forum.access;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

/**
 * Stored security events, newest first for the administration review, with the
 * filtered queries the audit export uses.
 */
public interface AuditEntryRepository extends JpaRepository<AuditEntry, Long> {

    /**
     * Filtered slice of the trail, newest first. Every filter is optional: a
     * {@code null} argument means "no restriction on this field".
     */
    @Query("""
            select entry from AuditEntry entry
            where (cast(:actor as string) is null or entry.actor = :actor)
              and (cast(:action as string) is null or entry.action = :action)
              and (cast(:since as timestamp) is null or entry.createdAt >= :since)
              and (cast(:until as timestamp) is null or entry.createdAt <= :until)
            order by entry.createdAt desc, entry.id desc
            """)
    List<AuditEntry> search(@Param("actor") String actor, @Param("action") String action,
            @Param("since") Instant since, @Param("until") Instant until, Pageable page);

    /**
     * Same filters as {@link #search}, as a counted page for the console table.
     * Spring Data derives the count query from the selection, so the two never
     * drift apart.
     */
    @Query("""
            select entry from AuditEntry entry
            where (cast(:actor as string) is null or entry.actor = :actor)
              and (cast(:action as string) is null or entry.action = :action)
            order by entry.createdAt desc, entry.id desc
            """)
    Page<AuditEntry> page(@Param("actor") String actor, @Param("action") String action, Pageable page);

    /**
     * How many entries each action has produced, busiest first. Feeds the action
     * filter of the audit console.
     */
    @Query("""
            select entry.action, count(entry)
            from AuditEntry entry
            group by entry.action
            order by count(entry) desc, entry.action asc
            """)
    List<Object[]> actionHistogram();
    /**
     * Rewrites the detail of the sign-in alerts older than the login-address
     * retention (S-90): the address those rows kept outlived the history it
     * came from. Rows already written without an address (the network only)
     * do not match the {@code ': '} the old wording used.
     */
    @Modifying
    @Query("""
            update AuditEntry entry set entry.detail = :detail
            where entry.action = 'login_new_address' and entry.createdAt < :before
              and entry.detail like '%: %'
            """)
    int forgetAddressesBefore(@Param("before") Instant before, @Param("detail") String detail);
}
