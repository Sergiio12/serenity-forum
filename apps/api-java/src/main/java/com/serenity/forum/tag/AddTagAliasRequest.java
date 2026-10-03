package com.serenity.forum.tag;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Display text from which the server creates a normalized tag alias slug. */
public record AddTagAliasRequest(
        @NotBlank
        @Size(min = 2, max = 60, message = "el sinónimo debe tener entre 2 y 60 caracteres")
        String alias) {
}
