package com.serenity.forum.post;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Payload for editing a message, with an optional public edit reason.
 */
public record EditPostRequest(
        @NotBlank
        @Size(min = 2, max = 20000, message = "el mensaje debe tener entre 2 y 20000 caracteres")
        String content,

        @Size(max = 200, message = "el motivo no puede superar los 200 caracteres")
        String reason) {

    /**
     * Convenience constructor for edits without a reason.
     */
    public EditPostRequest(String content) {
        this(content, null);
    }
}
