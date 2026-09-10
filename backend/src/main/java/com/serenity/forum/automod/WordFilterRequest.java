package com.serenity.forum.automod;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Payload to create an automoderation rule. The pattern is plain text: it is
 * matched as a whole word, never compiled as a regular expression.
 */
public record WordFilterRequest(
        @NotBlank(message = "Indica la expresión que se va a filtrar.")
        @Size(max = 80, message = "El patrón admite hasta 80 caracteres.")
        String pattern,

        @NotNull(message = "Indica qué hacer cuando el filtro salte.")
        WordFilterAction action) {
}
