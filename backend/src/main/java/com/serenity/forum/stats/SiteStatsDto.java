package com.serenity.forum.stats;

/**
 * Global totals of the community.
 */
public record SiteStatsDto(long members, long threads, long messages) {
}
