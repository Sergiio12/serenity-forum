package com.serenity.forum.category;

import java.time.Instant;

/**
 * Preview of the latest message of a board, shown on the forum index.
 */
public record LatestPostDto(Long threadId, String threadKey, String threadTitle, String authorUsername, Instant at) {
}
