package com.serenity.forum.user;

import java.time.Instant;

/**
 * Compact member representation used in member lists and post author cards.
 */
public record MemberCardDto(String username, String role, String title, int trophyPoints, long postCount,
        long likesReceived, boolean staff, boolean online, Instant createdAt, boolean banned, Instant mutedUntil,
        Instant lastSeenAt, String avatarUrl) {
}
