package com.serenity.forum.observability;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import com.serenity.forum.support.BaseIntegrationTest;

/**
 * Retention of the observability tables: rows past their window disappear
 * on the sweep, fresh ones stay, and the exact purge lands in the journal
 * being rotated — the diary remembers its own housekeeping.
 */
class ObservabilityMaintenanceFlowTest extends BaseIntegrationTest {

    @Autowired
    private EventJournalService journalService;

    @Autowired
    private EventJournalRepository journalRepository;

    @Autowired
    private SystemLogService systemLogService;

    @Autowired
    private SystemLogRepository systemLogRepository;

    @Autowired
    private ObservabilityMaintenance maintenance;

    @Test
    void theSweepErasesOnlyTheExpiredRowsAndLeavesReceipt() {
        journalService.record("INFO", "system", null, "retention_probe_fresh", "recién escrito");
        systemLogService.record(new SystemLogDtos.SystemLogEvent("INFO", "housekeeping",
                "incidente fresco de prueba", null, null, "/api/fresh", "GET", 500));

        journalService.record("INFO", "system", null, "retention_probe_old", "muy antiguo");
        journalRepository.findAll().stream()
                .filter(entry -> "retention_probe_old".equals(entry.getAction()))
                .forEach(entry -> {
                    entry.setCreatedAt(Instant.now().minus(Duration.ofDays(200)));
                    journalRepository.save(entry);
                });
        systemLogService.record(new SystemLogDtos.SystemLogEvent("INFO", "housekeeping",
                "incidente viejísimo de prueba", null, null, "/api/stale", "GET", 500));
        systemLogRepository.findAll().stream()
                .filter(entry -> "incidente viejísimo de prueba".equals(entry.getMessage()))
                .forEach(entry -> {
                    entry.setCreatedAt(Instant.now().minus(Duration.ofDays(90)));
                    systemLogRepository.save(entry);
                });

        maintenance.purgeExpired();

        assertThat(journalRepository.findAll().stream().map(JournalEvent::getAction))
                .contains("retention_probe_fresh", "observability_purged")
                .doesNotContain("retention_probe_old");
        assertThat(systemLogRepository.findAll().stream().map(SystemLog::getMessage))
                .contains("incidente fresco de prueba")
                .doesNotContain("incidente viejísimo de prueba");
    }
}
