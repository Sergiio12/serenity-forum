package com.serenity.forum.moderation;

import java.time.Instant;

/**
 * Rendered representation of a report for the moderation queue.
 */
public record ReportDto(long id, long postId, long threadId, String threadTitle, String reporterUsername,
        String reason, String category, String status, String resolutionNote, String handledByUsername,
        Instant createdAt, Instant handledAt) {
}
