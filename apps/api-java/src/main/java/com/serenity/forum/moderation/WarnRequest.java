package com.serenity.forum.moderation;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Payload for issuing a staff warning.
 */
public record WarnRequest(
        @NotBlank(message = "el motivo del aviso no puede estar vacío")
        @Size(max = 300, message = "el motivo no puede superar los 300 caracteres")
        String reason,

        @Max(value = 10, message = "el aviso vale como mucho 10 puntos")
        @Min(value = 1, message = "el aviso vale al menos 1 punto")
        Integer points) {
}
