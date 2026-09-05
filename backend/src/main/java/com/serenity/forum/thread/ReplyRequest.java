package com.serenity.forum.thread;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Payload for replying to an existing thread.
 */
public record ReplyRequest(
        @NotBlank
        @Size(min = 2, max = 20000, message = "el mensaje debe tener entre 2 y 20000 caracteres")
        String content) {
}
