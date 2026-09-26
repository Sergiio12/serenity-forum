package com.serenity.forum.moderation;

import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * Headline counters shown in the moderation dashboard.
 */
public record ModerationOverviewDto(long openReports, long resolvedReports, long bannedUsers, long mutedUsers,
        long deletedThreads, long logEntries, long activeBans, long openAppeals, long isolations,
        long warnings, long quarantined) {

    /** Everything waiting for a human verdict: reports, appeals and held messages. */
    @JsonProperty
    public long pending() {
        return openReports + openAppeals + quarantined;
    }
}
