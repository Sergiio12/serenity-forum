package com.serenity.forum.auth;

import java.time.Instant;
import java.util.List;

/**
 * One account that holds permissions, seen from the security tab of the
 * administration (B-83): which second factor protects it, if any. Never the
 * secrets themselves, only whether they exist.
 *
 * @param username     the account
 * @param role         {@code ADMIN}, {@code STAFF} or {@code MEMBER} (a member with delegated keys)
 * @param permissions  the effective catalogue keys, so the admin sees what is at stake
 * @param totpEnabled  whether the authenticator-app code is on
 * @param passkeyCount how many passkeys the account registered
 * @param lastSeenAt   last activity, to tell a dormant account from an active one
 * @param phishingResistant whether the account can only be opened with something a phishing page cannot
 *                          relay: at least one passkey and no code to relay
 */
public record TeamSecondFactorDto(String username, String role, List<String> permissions, boolean totpEnabled,
        int passkeyCount, Instant lastSeenAt, boolean phishingResistant) {

    /** Builds the row; the flag follows from the two factors. */
    public static TeamSecondFactorDto of(String username, String role, List<String> permissions,
            boolean totpEnabled, int passkeyCount, Instant lastSeenAt) {
        return new TeamSecondFactorDto(username, role, permissions, totpEnabled, passkeyCount, lastSeenAt,
                passkeyCount > 0 && !totpEnabled);
    }
}
