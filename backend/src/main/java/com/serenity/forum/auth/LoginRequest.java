package com.serenity.forum.auth;

import jakarta.validation.constraints.NotBlank;

/**
 * Payload for logging in. {@code identifier} accepts either the username or the email.
 */
public record LoginRequest(
        @NotBlank
        String identifier,

        @NotBlank
        String password) {
}
