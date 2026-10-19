package com.serenity.forum.auth;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** "I forgot my password": the username or the address of the account (ADR 0036). */
public record PasswordResetRequest(@NotBlank @Size(max = 120) String identifier) {
}
