package com.serenity.forum.observability;

import java.time.Duration;
import java.time.Instant;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Retention job for the unified event journal.
 *
 * <p>The journal keeps 180 days — its value is reconstructing what happened
 * long after the fact — and purges hourly. The purge lands in the very journal
 * it rotates, so the diary remembers its own housekeeping instead of silently
 * losing history.
 *
 * <p>The technical incident log used to be rotated here too. It is not any more:
 * those incidents are emitted to the external audit service, which applies its
 * own retention. Two retention policies over the same data would be two places
 * to get wrong.
 */
@Component
public class ObservabilityMaintenance {

    private static final Duration JOURNAL_RETENTION = Duration.ofDays(180);

    private final EventJournalRepository journal;
    private final EventJournalService journalService;

    public ObservabilityMaintenance(EventJournalRepository journal, EventJournalService journalService) {
        this.journal = journal;
        this.journalService = journalService;
    }

    /** Deletes every journal row beyond its retention window; hourly. */
    @Scheduled(fixedDelay = 3_600_000)
    @Transactional
    public void purgeExpired() {
        long purged = journal.deleteByCreatedAtBefore(Instant.now().minus(JOURNAL_RETENTION));
        if (purged > 0) {
            // Canal {@code audit} y no {@code system}: el canal técnico se fue con
            // los incidentes, y esto es en cambio un apunte sobre la gestión de los
            // propios registros de la plataforma, que es lo que el canal de
            // auditoría recoge.
            journalService.record("INFO", "audit", null, "journal_purged",
                    purged + " eventos del diario superaban su retención");
        }
    }
}
