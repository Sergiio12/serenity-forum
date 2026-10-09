package com.serenity.forum.moderation;

import java.time.Instant;

/**
 * Rendered isolation between two members for the staff console.
 */
public record IsolationDto(long id, String username, String targetUsername, String reason,
        String issuedByUsername, Instant createdAt, String avatarUrl) {
}
