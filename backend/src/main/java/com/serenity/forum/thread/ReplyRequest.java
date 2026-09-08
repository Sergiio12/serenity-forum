package com.serenity.forum.thread;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Payload of a reply. The sensitive flag covers the message behind a
 * "sensitive content" notice until the reader chooses to reveal it.
 */
public record ReplyRequest(
        @NotBlank
        @Size(min = 2, max = 20000, message = "el mensaje debe tener entre 2 y 20000 caracteres")
        String content,

        boolean sensitiveContent) {

    public ReplyRequest(String content) {
        this(content, false);
    }
}
