package com.serenity.forum.auth;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Body of {@code PUT /api/admin/users/{username}/email}: the new mailbox and why (ADR 0046). */
public record StaffEmailChangeRequest(
        @NotBlank
        @Email
        @Size(max = 120)
        @Pattern(regexp = "[^|:\\s]+", message = "la dirección no puede llevar espacios ni los signos | o :")
        String email,

        @Size(max = 300, message = "el motivo no puede superar los 300 caracteres")
        String reason) {
}
