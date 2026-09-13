package com.serenity.forum.profilepost;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Payload for editing a profile wall post (its author or the staff).
 */
public record UpdateProfilePostRequest(
        @NotBlank(message = "el mensaje no puede estar vacío")
        @Size(max = 1000, message = "el mensaje no puede superar los 1000 caracteres")
        String body) {
}
