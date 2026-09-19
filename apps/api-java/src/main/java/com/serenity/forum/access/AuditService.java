package com.serenity.forum.access;

import com.serenity.forum.observability.EventJournalService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Records the security trail of the board. Every entry is written in its own
 * transaction so an audited failure (a rejected login, a rate limit) survives
 * the rollback of the business transaction that caused it.
 */
@Service
public class AuditService {

    private final AuditEntryRepository entries;
    private final EventJournalService journal;

    public AuditService(AuditEntryRepository entries, EventJournalService journal) {
        this.entries = entries;
        this.journal = journal;
    }

    /**
     * Stores one event; the actor may be an attempted identifier that does
     * not correspond to any account.
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void record(String actor, String action, String detail) {
        String trimmed = detail == null ? null : (detail.length() > 400 ? detail.substring(0, 400) : detail);
        entries.save(new AuditEntry(actor == null ? "" : actor, action, trimmed));
        journal.record("INFO", "audit", actor, action, trimmed);
    }
}
