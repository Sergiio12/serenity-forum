package com.serenity.forum.trophy;

/**
 * Public representation of a trophy definition.
 */
public record TrophyDto(String code, String title, String description, int points, TrophyMetric metric,
        long threshold) {
}
