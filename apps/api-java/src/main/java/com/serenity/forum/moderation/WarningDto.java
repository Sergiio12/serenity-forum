package com.serenity.forum.moderation;

import java.time.Instant;

/**
 * Public shape of a warning, used in profiles (staff only) and the console.
 */
public record WarningDto(Long id, String username, String issuedByUsername, String reason, int points,
        Instant createdAt, String avatarUrl) {
}
