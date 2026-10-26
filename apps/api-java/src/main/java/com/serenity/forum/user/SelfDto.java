package com.serenity.forum.user;

import java.time.Instant;
import java.util.List;

/**
 * Representation of the logged-in member, including their email (only visible to themselves).
 * {@code deletionScheduledFor} is the day the account will be erased if the member does not
 * cancel the request they made (ADR 0018); null when there is no open request. {@code lang}
 * is the language saved in the account (ADR 0027), null when the browser decides.
 * {@code permissions} are the catalogue keys the member effectively holds (role default plus
 * delegated overrides, S-27): the SPA decides with them which consoles to offer (B-72).
 * {@code passkeyCount} is how many passkeys the account holds (ADR 0043): with
 * {@code totpEnabled} it tells the SPA which second factor, if any, protects the account.
 */
public record SelfDto(Long id, String username, String email, String role, String title, String bio,
        int trophyPoints, long postCount, long likesReceived, Instant createdAt, String location,
        String signature, java.time.LocalDate birthDate, String gender, boolean totpEnabled, String avatarUrl,
        Instant quietUntil, Instant deletionScheduledFor, String lang, List<String> permissions,
        int passkeyCount) {
}
