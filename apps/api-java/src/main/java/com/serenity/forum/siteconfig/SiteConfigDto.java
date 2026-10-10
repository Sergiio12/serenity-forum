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
        int minimumAge) {
}
