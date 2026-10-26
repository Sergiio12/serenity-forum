package com.serenity.forum.moderation;

import java.time.Instant;

/**
 * Rendered appeal for the staff console and for the member's own view.
 */
public record AppealDto(long id, String username, long banId, String message, String status,
        String assignedToUsername, String resolutionNote, Instant createdAt, Instant resolvedAt,
        String banReason, Instant banCreatedAt, Instant banExpiresAt) {

    /**
     * The same appeal as its author sees it: without the name of the team
     * member handling it (S-91). The team signs sanctions and verdicts as a
     * team (S-36); who is looking at an appeal is a detail for the console,
     * not a name to hand to the person it sanctions.
     */
    public static AppealDto forTheMember(AppealDto appeal) {
        return new AppealDto(appeal.id(), appeal.username(), appeal.banId(), appeal.message(), appeal.status(),
                null, appeal.resolutionNote(), appeal.createdAt(), appeal.resolvedAt(), appeal.banReason(),
                appeal.banCreatedAt(), appeal.banExpiresAt());
    }
}
