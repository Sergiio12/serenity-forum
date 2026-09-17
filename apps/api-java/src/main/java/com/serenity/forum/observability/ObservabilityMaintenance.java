package com.serenity.forum.observability;

import java.time.Duration;
import java.time.Instant;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Retention job for the observability tables. The unified journal keeps 180
 * days —its value is reconstructing incidents long after the fact— and the
 * system incident log keeps 60, past which both purge hourly. The purge
 * itself lands in the very journal it rotates, so the diary remembers its
 * own housekeeping instead of silently losing history.
 */
@Component
public class ObservabilityMaintenance {

    private static final Duration JOURNAL_RETENTION = Duration.ofDays(180);
    private static final Duration SYSTEM_LOG_RETENTION = Duration.ofDays(60);

    private final EventJournalRepository journal;
    private final SystemLogRepository systemLogs;
    private final EventJournalService journalService;

    public ObservabilityMaintenance(EventJournalRepository journal, SystemLogRepository systemLogs,
            EventJournalService journalService) {
        this.journal = journal;
        this.systemLogs = systemLogs;
        this.journalService = journalService;
    }

    /** Deletes every row beyond its retention window; hourly. */
    @Scheduled(fixedDelay = 3_600_000)
    @Transactional
    public void purgeExpired() {
        Instant now = Instant.now();
        long purgedJournal = journal.deleteByCreatedAtBefore(now.minus(JOURNAL_RETENTION));
        long purgedLogs = systemLogs.deleteByCreatedAtBefore(now.minus(SYSTEM_LOG_RETENTION));
        if (purgedJournal > 0 || purgedLogs > 0) {
            journalService.record("INFO", "system", null, "observability_purged",
                    purgedJournal + " eventos del diario y " + purgedLogs
                            + " incidentes superaban su retención");
        }
    }
}
