package com.serenity.forum.thread;

import jakarta.validation.constraints.NotNull;

/**
 * Payload for staff moderation actions on a thread.
 */
public record ModerateThreadRequest(
        @NotNull
        Boolean sticky,

        @NotNull
        Boolean locked) {
}
