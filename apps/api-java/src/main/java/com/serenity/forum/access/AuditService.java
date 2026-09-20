package com.serenity.forum.access;

import com.serenity.forum.observability.ObservabilityContext;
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

    public AuditService(AuditEntryRepository entries) {
        this.entries = entries;
    }

    /**
     * Stores one event; the actor may be an attempted identifier that does
     * not correspond to any account.
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void record(String actor, String action, String detail) {
        entries.save(new AuditEntry(bound(actor, MAX_ACTOR, ""), bound(action, MAX_ACTION, UNKNOWN_ACTION),
                bound(withCorrelation(detail), MAX_DETAIL, null)));
    }

    /**
     * Appends the correlation identifier of the request being served.
     *
     * <p>It used to have a column of its own in the event journal. That table is
     * gone —it was a mirror of this one and of {@code moderation_log}, and nothing
     * read it— but the correlation is the one thing it held that these tables do
     * not: it is what ties every entry of a single request together. Dropping the
     * table was right; dropping that silently would have cost more than the table.
     *
     * <p>Room for the suffix is reserved <em>before</em> truncating, so a long
     * detail cannot push the correlation out of the column and leave the entry
     * looking complete while having lost the one part that makes it traceable.
     */
    private static String withCorrelation(String detail) {
        var correlation = ObservabilityContext.correlationId();
        if (correlation.isEmpty()) {
            return detail;
        }
        String suffix = " · rid=" + correlation.get();
        String base = detail == null ? "" : detail;
        int room = MAX_DETAIL - suffix.length();
        if (base.length() > room) {
            base = base.substring(0, Math.max(0, room - 1)) + "…";
        }
        return base + suffix;
    }

    /** Cuts the value to the width of its column, or replaces it when empty. */
    private static String bound(String value, int max, String fallback) {
        if (value == null || value.isBlank()) {
            return fallback;
        }
        return value.length() > max ? value.substring(0, max) : value;
    }
}
