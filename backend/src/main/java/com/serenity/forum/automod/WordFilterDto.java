package com.serenity.forum.automod;

import java.time.Instant;

/**
 * A word filter as the administration sees it, including how many messages it
 * has already caught.
 */
public record WordFilterDto(long id, String pattern, String action, boolean enabled, long hits,
        String createdByUsername, Instant createdAt) {
}
