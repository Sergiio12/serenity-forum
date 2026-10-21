package com.serenity.forum.safety;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Verdict of a human reviewer on a signal.
 */
public record SafetyReviewRequest(
        @NotNull(message = "Indica qué se hizo con la señal.")
        SafetyOutcome outcome,
        @Size(max = 1000, message = "La nota no puede superar 1000 caracteres.")
        String note) {
}
