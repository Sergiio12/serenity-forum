package com.serenity.forum.moderation;

import java.time.Instant;

/**
 * Rendered representation of a report for the moderation queue. The reported
 * content travels with it ({@link ReportedContentDto}) so the reviewer does not
 * have to open the thread to judge the complaint.
 */
public record ReportDto(long id, long postId, String postKey, long threadId, String threadTitle,
        String reporterUsername,
        String reason, String category, String status, String resolutionNote, String handledByUsername,
        Instant createdAt, Instant handledAt, String contextType, String contextLabel, String contextOwner,
        ReportedContentDto content) {

    /** Context of a report about a forum message. */
    public static final String CONTEXT_THREAD = "HILO";

    /** Context of a report about a profile wall post. */
    public static final String CONTEXT_WALL = "MURO";

    /** Context of a report whose content was deleted before the review. */
    public static final String CONTEXT_DELETED = "ELIMINADO";

    /** Label of a report whose content was deleted before the review. */
    public static final String LABEL_DELETED = "contenido eliminado";
}
