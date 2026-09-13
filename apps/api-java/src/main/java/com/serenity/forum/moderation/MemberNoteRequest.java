package com.serenity.forum.moderation;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Body of "add a private staff note".
 */
public record MemberNoteRequest(
        @NotBlank(message = "La nota no puede quedar vacía.")
        @Size(max = 1000, message = "La nota admite hasta 1000 caracteres.") String note) {
}
