package com.serenity.forum.access;

import java.time.Instant;

/**
 * Public view of one stored security event.
 */
public record AuditDto(Long id, String actor, String action, String detail, Instant createdAt) {
}
