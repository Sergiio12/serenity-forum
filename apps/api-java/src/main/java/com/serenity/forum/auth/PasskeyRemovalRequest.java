package com.serenity.forum.auth;

import jakarta.validation.constraints.NotBlank;

/** Retiring a passkey asks for the password: a stolen session must not be able to strip the factor. */
public record PasskeyRemovalRequest(@NotBlank(message = "Escribe tu contraseña actual.") String currentPassword) {
}
