package com.serenity.forum.observability;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import com.serenity.forum.support.BaseIntegrationTest;

/**
 * Retention of the event journal: rows past their window disappear on the
 * sweep, fresh ones stay, and the purge lands in the journal being rotated —
 * the diary remembers its own housekeeping.
 *
 * <p>The technical incident log used to be rotated here too. It is not any
 * more: those incidents are emitted to the external audit service, which
 * applies its own retention. What is left to test is the journal on its own.
 */
class ObservabilityMaintenanceFlowTest extends BaseIntegrationTest {

    @Autowired
    private EventJournalService journalService;

    @Autowired
    private EventJournalRepository journalRepository;

    @Autowired
    private ObservabilityMaintenance maintenance;

    @Test
    void theSweepErasesOnlyTheExpiredRowsAndLeavesReceipt() {
        journalService.record("INFO", "moderation", null, "retention_probe_fresh", "recién escrito");

        // Las filas vencidas se insertan ya con su fecha en el pasado: la fecha
        // de nacimiento de una fila no se mueve después, así que la retención se
        // prueba escribiendo atrás, no editando lo ya escrito.
        JournalEvent agedEvent = new JournalEvent();
        agedEvent.apply(new JournalDtos.JournalEnvelope(Instant.now().minus(Duration.ofDays(200)),
                "INFO", "moderation", null, null, null, "retention_probe_old", "muy antiguo"));
        journalRepository.save(agedEvent);

        maintenance.purgeExpired();

        assertThat(journalRepository.findAll().stream().map(JournalEvent::getAction))
                .contains("retention_probe_fresh", "journal_purged")
                .doesNotContain("retention_probe_old");
    }

    /**
     * A sweep with nothing to purge stays silent.
     *
     * <p>It runs every hour. Writing a receipt every time regardless would fill
     * the journal with housekeeping noise and bury the entries that matter.
     */
    @Test
    void aSweepWithNothingToDoWritesNoReceipt() {
        long before = journalRepository.findAll().stream()
                .filter(entry -> "journal_purged".equals(entry.getAction())).count();

        maintenance.purgeExpired();
        maintenance.purgeExpired();

        long after = journalRepository.findAll().stream()
                .filter(entry -> "journal_purged".equals(entry.getAction())).count();
        assertThat(after).isEqualTo(before);
    }
}
