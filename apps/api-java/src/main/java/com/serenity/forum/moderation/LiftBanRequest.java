package com.serenity.forum.moderation;

import jakarta.validation.constraints.Size;

/**
 * Payload for lifting a ban with an optional note.
 */
public record LiftBanRequest(
        @Size(max = 400)
        String note) {
}
