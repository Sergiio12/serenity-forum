package com.serenity.forum.moderation;

import java.time.Instant;

/**
 * Rendered appeal for the staff console and for the member's own view.
 */
public record AppealDto(long id, String username, long banId, String message, String status,
        String assignedToUsername, String resolutionNote, Instant createdAt, Instant resolvedAt,
        String banReason, Instant banCreatedAt, Instant banExpiresAt) {
}
