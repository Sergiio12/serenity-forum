package com.serenity.forum.auth;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Body of {@code POST /api/auth/change-email}: the password is the proof, the address the wish. */
public record ChangeEmailRequest(
        @NotBlank(message = "indica tu contraseña actual")
        String currentPassword,

        @NotBlank
        @Email
        @Size(max = 120)
        @Pattern(regexp = "[^|:\\s]+", message = "la dirección no puede llevar espacios ni los signos | o :")
        String newEmail) {
}
