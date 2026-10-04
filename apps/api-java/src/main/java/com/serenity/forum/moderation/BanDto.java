package com.serenity.forum.moderation;

import java.time.Instant;

/**
 * Rendered suspension for the staff console. {@code remainingSeconds} is -1
 * for permanent bans and 0 for ones already elapsed.
 */
public record BanDto(long id, String username, String issuedByUsername, String reason, Instant createdAt,
        Instant expiresAt, long remainingSeconds, Instant liftedAt, String liftedByUsername, String liftNote,
        String avatarUrl) {
}
