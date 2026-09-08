package com.serenity.forum.moderation;

import java.time.Instant;

/**
 * Rendered representation of a report for the moderation queue.
 */
public record ReportDto(long id, long postId, long threadId, String threadTitle, String reporterUsername,
        String reason, String category, String status, String resolutionNote, String handledByUsername,
        Instant createdAt, Instant handledAt, String contextType, String contextLabel, String contextOwner) {

    /** Context of a report about a forum message. */
    public static final String CONTEXT_THREAD = "HILO";

    /** Context of a report about a profile wall post. */
    public static final String CONTEXT_WALL = "MURO";
}
