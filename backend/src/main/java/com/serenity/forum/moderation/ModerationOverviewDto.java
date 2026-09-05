package com.serenity.forum.moderation;

/**
 * Headline counters shown in the moderation dashboard.
 */
public record ModerationOverviewDto(long openReports, long resolvedReports, long bannedUsers, long mutedUsers,
        long deletedThreads, long logEntries, long activeBans, long openAppeals, long isolations,
        long warnings) {
}
