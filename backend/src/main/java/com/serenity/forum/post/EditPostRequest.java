package com.serenity.forum.post;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Payload for editing a message.
 */
public record EditPostRequest(
        @NotBlank
        @Size(min = 2, max = 20000, message = "el mensaje debe tener entre 2 y 20000 caracteres")
        String content) {
}
