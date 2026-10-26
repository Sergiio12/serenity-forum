package com.serenity.forum.auth;

import jakarta.validation.constraints.NotBlank;

/** Re-proves the credentials of an open session with the password (S-56). */
public record ReauthRequest(@NotBlank(message = "Escribe tu contraseña actual.") String password) {
}
