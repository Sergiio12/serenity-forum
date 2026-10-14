package com.serenity.forum.user;

import java.time.Instant;

/**
 * Representation of the logged-in member, including their email (only visible to themselves).
 * {@code deletionScheduledFor} is the day the account will be erased if the member does not
 * cancel the request they made (ADR 0018); null when there is no open request. {@code lang}
 * is the language saved in the account (ADR 0027), null when the browser decides.
 */
public record SelfDto(Long id, String username, String email, String role, String title, String bio,
        int trophyPoints, long postCount, long likesReceived, Instant createdAt, String location,
        String signature, java.time.LocalDate birthDate, String gender, boolean totpEnabled, String avatarUrl,
        Instant quietUntil, Instant deletionScheduledFor, String lang) {
}
