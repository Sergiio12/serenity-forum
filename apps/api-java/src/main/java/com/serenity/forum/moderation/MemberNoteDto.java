package com.serenity.forum.moderation;

import java.time.Instant;

/**
 * Public shape of a private staff note.
 */
public record MemberNoteDto(long id, String authorUsername, String note, Instant createdAt) {
}
