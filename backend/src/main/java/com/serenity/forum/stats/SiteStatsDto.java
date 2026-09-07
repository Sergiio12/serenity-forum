package com.serenity.forum.stats;

/**
 * Public totals of the board, shown in the home statistics strip: members,
 * discussions, messages and the latest registered member.
 */
public record SiteStatsDto(long members, long threads, long messages, String latestMemberUsername) {
}
