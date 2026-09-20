package com.serenity.forum.access;

import com.serenity.forum.observability.EventJournalService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Records the security trail of the board. Every entry is written in its own
 * transaction so an audited failure (a rejected login, a rate limit) survives
 * the rollback of the business transaction that caused it.
 *
 * <p>The trail is a witness, never a cause: everything it stores is bounded to
 * the width of its column before the insert, because the actor of a rejected
 * sign-in is whatever the visitor typed —an email, a typo, a probe— and a value
 * too long used to fail the write and turn a 401 into a 500.</p>
 */
@Service
public class AuditService {

    /** Widths of the columns of {@code audit_log}. */
    private static final int MAX_ACTOR = 120;
    private static final int MAX_ACTION = 60;
    private static final int MAX_DETAIL = 400;

    /** Written when an event reaches the trail without an action name. */
    private static final String UNKNOWN_ACTION = "desconocida";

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
        entries.save(new AuditEntry(bound(actor, MAX_ACTOR, ""), bound(action, MAX_ACTION, UNKNOWN_ACTION),
                bound(detail, MAX_DETAIL, null)));
        journal.record("INFO", "audit", actor, action, detail);
    }

    /** Cuts the value to the width of its column, or replaces it when empty. */
    private static String bound(String value, int max, String fallback) {
        if (value == null || value.isBlank()) {
            return fallback;
        }
        return value.length() > max ? value.substring(0, max) : value;
    }
}
