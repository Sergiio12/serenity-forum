package com.serenity.forum.audit;

import com.serenity.forum.auth.AuthenticatedMember;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.Optional;

/**
 * Who is writing right now.
 *
 * <p>The audit callbacks of {@link AuditableEntity} run inside the entity, which
 * is not a Spring bean and cannot be injected anything, so the actor is read from
 * the security context here. {@link AuthenticatedMember} already carries the
 * database identifier —the authentication filter loaded the member to let the
 * request through—, so stamping a write costs no extra query.</p>
 *
 * <p>An empty optional means «the system»: the demonstration seed, the
 * maintenance tasks and the Flyway backfills. That is why the three actor columns
 * are nullable and why {@code NULL} reads as «no member behind this write» rather
 * than as a missing datum.</p>
 */
public final class AuditActors {

    /** Actor of a write with no member behind it: the seed and the maintenance tasks. */
    public static final String SYSTEM = "sistema";

    private AuditActors() {
        // Utility class: no instances.
    }

    /** Identifier of the member behind the current request, if any. */
    public static Optional<Long> current() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof AuthenticatedMember member) {
            return Optional.ofNullable(member.getId());
        }
        return Optional.empty();
    }

    /** The same identifier, or {@code null} for system writes. */
    public static Long currentOrNull() {
        return current().orElse(null);
    }

    /**
     * Name of the member behind the current request, for the trails that record a
     * username instead of an identifier. Read from the same principal, so it costs no
     * query either.
     */
    public static Optional<String> currentUsername() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof AuthenticatedMember member) {
            return Optional.ofNullable(member.getUsername());
        }
        return Optional.empty();
    }
}
