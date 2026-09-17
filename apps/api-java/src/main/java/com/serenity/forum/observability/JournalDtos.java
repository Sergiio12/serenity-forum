package com.serenity.forum.observability;

import java.time.Instant;

/**
 * Payloads of the unified event journal: the envelope every journal write
 * uses and the read view the administration explorer serves.
 */
public final class JournalDtos {

    private JournalDtos() {
        // Container of records: no instances.
    }

    /**
     * Envelope of one journal write: when it happened, severity, channel, who
     * acted, client address, correlation of the request chain, machine action
     * and free detail.
     */
    public record JournalEnvelope(Instant at, String level, String channel, String actor, String ip,
            String correlationId, String action, String detail) {
    }

    /**
     * Filters of the explorer: any field may be null; the created order is
     * always newest first.
     */
    public record JournalFilter(String level, String channel, String actor, String ip,
            String correlationId, String term) {
    }

    /**
     * Read view of one journal entry.
     */
    public record JournalEventDto(long id, Instant createdAt, String level, String channel,
            String actor, String ip, String correlationId, String action, String detail) {
    }
}
