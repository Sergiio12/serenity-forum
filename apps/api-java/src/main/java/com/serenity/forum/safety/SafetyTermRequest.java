package com.serenity.forum.safety;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Body of a new lexicon entry.
 */
public record SafetyTermRequest(
        @NotBlank(message = "Escribe la expresión que debe detectarse.")
        @Size(max = 120, message = "La expresión no puede superar 120 caracteres.")
        String pattern,
        @NotNull(message = "Indica la gravedad.")
        SafetySeverity severity) {
}
