package com.serenity.forum.auth;

import jakarta.validation.constraints.NotBlank;

/** Activation or deactivation of the second factor: the six-digit code alone. */
public record TotpCodeRequest(
        @NotBlank
        String code) {
}
