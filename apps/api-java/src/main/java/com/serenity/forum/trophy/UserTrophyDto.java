package com.serenity.forum.trophy;

import java.time.Instant;

/**
 * Public representation of a trophy earned by a member.
 */
public record UserTrophyDto(String code, String title, int points, Instant awardedAt) {
}
