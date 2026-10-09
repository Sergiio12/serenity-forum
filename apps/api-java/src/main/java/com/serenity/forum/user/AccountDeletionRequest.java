package com.serenity.forum.user;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Proof of identity that accompanies a self-service deletion request (ADR 0018):
 * the current password and, when the account uses it, a second-factor code.
 */
public record AccountDeletionRequest(
        @NotBlank(message = "Escribe tu contraseña para confirmar.") @Size(max = 72) String password,
        @Size(max = 12) String totp) {
}
