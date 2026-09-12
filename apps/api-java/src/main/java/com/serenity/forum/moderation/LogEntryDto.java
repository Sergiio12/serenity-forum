package com.serenity.forum.moderation;

import java.time.Instant;

/**
 * One rendered entry of the staff audit trail.
 */
public record LogEntryDto(long id, String moderatorUsername, String action, String targetType, String targetLabel,
        String detail, Instant createdAt) {
}
