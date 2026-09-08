package com.serenity.forum.tag;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Payload for renaming a tag (staff only).
 */
public record RenameTagRequest(
        @NotBlank
        @Size(min = 2, max = 60, message = "el título debe tener entre 2 y 60 caracteres")
        String title) {
}
