package com.serenity.forum.user;

/**
 * Ranking snapshot of a member: leaderboard position, trophy points and the
 * distance in points to the next member title.
 */
public record RankDto(long position, long totalMembers, int points, String title, String nextTitle,
        int pointsToNext) {
}
