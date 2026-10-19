package com.serenity.forum.siteconfig;

/**
 * Public view of the board configuration. Everyone can read it (footer,
 * help pages, register form); only administrators can change it.
 */
public record SiteConfigDto(
        String siteName,
        String tagline,
        boolean registrationOpen,
        String rulesText,
        String accessMode,
        /** Minimum age of the community, so the register form shows the same number the API enforces. */
        int minimumAge,
        /** Whether "I forgot my password" can be offered: true exactly when the forum can send mail (ADR 0036). */
        boolean passwordResetAvailable,
        /** Where a person locked out of the account writes to the team (ADR 0037); null when not configured. */
        String contactEmail) {
}
