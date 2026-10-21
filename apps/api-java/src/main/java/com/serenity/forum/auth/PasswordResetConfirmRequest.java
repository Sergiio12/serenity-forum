package com.serenity.forum.auth;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** The link in the recovery mail plus the new password (ADR 0036). */
public record PasswordResetConfirmRequest(
        @NotBlank @Size(max = 512) String token,

        @NotBlank
        @Size(min = 10, max = 72, message = "la contraseña debe tener entre 10 y 72 caracteres")
        @Pattern(regexp = "(?=.*[A-Z])(?=.*[a-z])(?=.*\\d).*",
                message = "la contraseña debe incluir mayúscula, minúscula y número")
        String password) {
}
