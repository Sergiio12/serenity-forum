package com.serenity.forum.observability;

import java.time.Instant;

/** Read models of the system log. */
public final class SystemLogDtos {

    private SystemLogDtos() {
    }

    /**
     * Payload of one anomaly about to be persisted. Kept as a single object
     * so the write path has one parameter.
     */
    public record SystemLogEvent(String level, String source, String message, String detail,
            String username, String path, String httpMethod, Integer httpStatus) {
    }

    /** One anomaly row. */
    public record SystemLogDto(long id, String level, String source, String message, String detail,
            String username, String path, String httpMethod, Integer httpStatus, boolean resolved,
            String resolvedBy, Instant createdAt) {
    }

    /** Dashboard of the last 24 hours plus the pending backlog. */
    public record SystemLogStats(long errors24h, long warnings24h, long total24h, long open,
            java.util.List<String> sources) {
    }

    /** Result of closing every open incident. */
    public record ResolveResult(int resolved) {
    }
}
