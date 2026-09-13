package com.serenity.forum.auth;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Payload for creating a new account.
 */
public record RegisterRequest(
        @NotBlank
        @Size(min = 3, max = 20)
        @Pattern(regexp = "^[A-Za-z0-9_]+$", message = "solo letras, números y guion bajo")
        String username,

        @NotBlank
        @Email
        @Size(max = 120)
        String email,

        @NotBlank
        @Size(min = 8, max = 100)
        String password,

        /** Required only while the board runs in private mode. */
        @Size(max = 32, message = "el código de invitación no puede superar los 32 caracteres")
        String inviteCode) {
}
