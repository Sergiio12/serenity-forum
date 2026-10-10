package com.serenity.forum.auth;

import com.serenity.forum.user.AgePolicy;
import jakarta.validation.constraints.AssertTrue;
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
        @Size(min = 10, max = 72, message = "la contraseña debe tener entre 10 y 72 caracteres")
        @Pattern(regexp = "(?=.*[A-Z])(?=.*[a-z])(?=.*\\d).*",
                message = "la contraseña debe incluir mayúscula, minúscula y número")
        String password,

        /** Required only while the board runs in private mode. */
        @Size(max = 32, message = "el código de invitación no puede superar los 32 caracteres")
        String inviteCode,

        /** The person declares to be at least {@link AgePolicy#MINIMUM_AGE}; absent counts as false. */
        @AssertTrue(message = AgePolicy.DECLARATION_MESSAGE)
        boolean ageConfirmed) {
}
