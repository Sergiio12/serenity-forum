package com.serenity.forum.user;

import java.time.Instant;

/**
 * Representation of the logged-in member, including their email (only visible to themselves).
 */
public record SelfDto(Long id, String username, String email, String role, String title, String bio,
        int trophyPoints, long postCount, long likesReceived, Instant createdAt, String location,
        String signature, java.time.LocalDate birthDate, String gender, boolean totpEnabled, String avatarUrl,
        Instant quietUntil) {
}
