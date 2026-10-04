package com.serenity.forum.category;

import java.time.Instant;

/**
 * Preview of the latest message of a board, shown on the forum index: the
 * newest message the community can read, with the identifiers the thread page
 * needs to open it in place. {@code postId}/{@code postKey} are null when the
 * only content of the thread is still held in the quarantine; the preview then
 * names the thread and its author, as the board listing already does. The
 * optional avatar URL follows the same public-card contract.
 */
public record LatestPostDto(Long threadId, String threadKey, String threadTitle, Long postId, String postKey,
        String authorUsername, Instant at, String authorAvatarUrl) {
}
