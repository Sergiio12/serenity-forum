package com.serenity.forum.profilepost;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Payload for commenting on a profile wall post.
 */
public record CreateProfileCommentRequest(
        @NotBlank(message = "el comentario no puede estar vacío")
        @Size(max = 500, message = "el comentario no puede superar los 500 caracteres")
        String body) {
}
