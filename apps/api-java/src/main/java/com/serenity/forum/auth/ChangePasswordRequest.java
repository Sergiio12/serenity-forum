package com.serenity.forum.auth;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Payload for changing the password of the logged-in member.
 */
public record ChangePasswordRequest(
        @NotBlank(message = "indica tu contraseña actual")
        String currentPassword,

        @NotBlank(message = "la nueva contraseña no puede estar vacía")
        @Size(min = 10, max = 72, message = "la nueva contraseña debe tener entre 10 y 72 caracteres")
        @Pattern(regexp = "(?=.*[A-Z])(?=.*[a-z])(?=.*\\d).*",
                message = "la contraseña debe incluir mayúscula, minúscula y número")
        String newPassword) {
}
