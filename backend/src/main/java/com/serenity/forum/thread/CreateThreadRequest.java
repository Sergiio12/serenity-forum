package com.serenity.forum.thread;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Payload for opening a new thread: a title plus the content of its first message.
 */
public record CreateThreadRequest(
        @NotBlank
        @Size(min = 5, max = 150, message = "el título debe tener entre 5 y 150 caracteres")
        String title,

        @NotBlank
        @Size(min = 10, max = 20000, message = "el mensaje debe tener entre 10 y 20000 caracteres")
        String content) {
}
